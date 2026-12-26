// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what the person sees of an AI at work (P-2839, P-2840, B-413): every command run for an AI or a program is in the log and the
 * person's own hand is not, but their code and flows are, as their own (P-2885); secrets are masked; the log says what was changed and takes it back; it is kept, capped and says so; Stopp ends
 * the command and closes the way in; the top bar, the followed view and the marks in the table, on the map and in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.ai.follow');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const log = () => D.require('data/ai-log');
  const marks = D.require('data/ai-marks');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms = 8000, what = 'condition') { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(40); } }
  const yes = async () => true;
  const bridge = { ai: true, by: { way: 'bridge', name: 'Provprogrammet', version: '1.2' } };
  const run = (name, args, o = {}) => D.require('data/commands').run(name, args, Object.assign({ approve: yes }, bridge, o));
  const table = (name) => datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 3], ['Kil', 5]] });
  const edit = (id, rowid, value) => ({ dataset: id, operation: 'edit_cell', params: JSON.stringify({ rowid, column: 'antal', value: String(value) }) });
  /** The newest entry of a command, once what it changed has been told. */
  async function newest(name) { await D.require('data/commands').looked(); return (await log().list()).entries.find((e) => !name || e.command === name); }
  const shellFollow = () => localStorage.removeItem('dataspatium.ai.follow');
  async function withApp(fn, width = 1400) {
    await D.ensure(['flows']);
    const root = document.createElement('div'); root.style.cssText = `position:absolute; left:-10000px; top:0; width:${width}px; height:900px;`; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    let shell = null;
    try { shell = await D.require('app').start(root); await waitFor(() => shell.aiWork, 8000, 'the pill'); shell.aiWork.tuning.hands = 0; shell.aiWork.tuning.move = 0; shell.aiWork.tuning.say = 0; shell.aiWork.tuning.linger = 200; await fn(shell, root); } finally {
      marks.clear(); if (shell && shell.active && shell.active.deactivate) shell.active.deactivate(); root.remove(); for (const d of document.querySelectorAll('dialog[open]')) /** @type {any} */ (d).close();
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  test('ai log: what a program runs is logged with who, where and what it changed, and the person\'s own runs are not', async (assert) => {
    await D.ensure(['flows']); await log().clear(); const ds = await table('Loggtabell');
    try {
      const commands = D.require('data/commands');
      assert.ok((await commands.run('read_rows', { dataset: ds.id }, {})).ok, 'the person reads'); assert.equal((await log().list()).total, 0, 'their own hand is not logged');
      assert.ok((await run('read_rows', { dataset: ds.id })).ok); const read = await newest();
      assert.ok(read.command === 'read_rows' && !read.writes && read.state === 'done' && read.approved === null && read.by.name === 'Provprogrammet' && read.by.way === 'bridge' && read.dataset.name === 'Loggtabell', JSON.stringify(read));
      const done = await run('apply_operation', edit(ds.id, 2, 33)); assert.ok(done.ok, done.error); const e = await newest('apply_operation');
      assert.ok(e.writes && e.approved === true && e.mode === 'bearbeta' && e.title && e.args.some(([k, v]) => k === 'column' && v === 'antal'), JSON.stringify(e));
      assert.deepEqual([e.changed.added, e.changed.changed, e.changed.removed], [0, 1, 0], 'one row changed');
      const m = marks.of(ds.id); assert.ok(m && m.kinds[2] === 'changed' && m.cells[2].join() === 'antal', JSON.stringify(m));
      assert.ok((await run('apply_operation', edit(ds.id, 1, 11), { approve: async () => false })).ok === false); const no = await newest('apply_operation');
      assert.ok(no.state === 'refused' && no.approved === false && !no.changed, JSON.stringify(no));
      const wrong = await run('read_rows', { dataset: 'finns inte' }); assert.ok(!wrong.ok); const bad = await newest('read_rows'); assert.ok(bad.state === 'error' && bad.error, JSON.stringify(bad));
      // What the program itself may read of it holds no argument values.
      const told = await run('list_ai_log', { limit: 10 }); assert.ok(told.ok, told.error); assert.ok(told.result.entries.length >= 4 && told.result.entries.every((x) => !('args' in x) && !('title' in x)) && told.result.entries.some((x) => x.changed === 1 && x.program === 'Provprogrammet'), JSON.stringify(told.result).slice(0, 400));
    } finally { marks.clear(); await datasets.remove(ds.id); }
    return 'ok';
  });

  test('ai log: keys, tokens and passwords never reach the log', async (assert) => {
    await D.ensure(['flows']); const l = log(); const H = l.HIDDEN;
    assert.equal(l.brief('api_key', 'abc123'), H); assert.equal(l.brief('losenord', 'hemligt'), H); assert.equal(l.brief('salt', 'x'), H);
    for (const [text, gone] of [['Authorization: Bearer abcdefgh12345', 'abcdefgh12345'], ['key sk-abcdefghij123', 'abcdefghij123'], ['https://ombud:ord@server.se/x', 'ord@'], ['https://a.se/?token=hemligt1&x=1', 'hemligt1'], ['password = "hemligt2"', 'hemligt2']]) assert.ok(!l.masked(text).includes(gone), text + ' -> ' + l.masked(text));
    assert.ok(!l.brief('params', '{"a": {"apiKey": "hemligt3"}, "b": 1}').includes('hemligt3'), 'a key inside'); assert.equal(l.masked('Vägg S, 3,5 m'), 'Vägg S, 3,5 m', 'other text stands');
    assert.ok(!JSON.stringify(l.short({ dataset: 'a', operation: 'pseudonymize', params: JSON.stringify({ columns: ['namn'], salt: 'hemligt4' }) })).includes('hemligt4'), 'an operation\'s salt');
    return 'ok';
  });

  test('ai log: the last change is undone from the log, one that others have built on is not, and what was made goes to the trash', async (assert) => {
    await D.ensure(['flows']); await log().clear(); const ds = await table('Ångertabell'); const ids = [ds.id];
    const value = async (rowid) => (await (await datasets.ensureOpen(ds.id)).engine.exec('select antal from data where rowid = ' + rowid))[0].values[0][0];
    try {
      await run('apply_operation', edit(ds.id, 1, 100)); const first = await newest('apply_operation'); await run('apply_operation', edit(ds.id, 2, 200)); const second = await newest('apply_operation');
      assert.equal(await log().undoable(first), null, 'not the first while the second stands'); assert.equal(await log().undoable(second), 'steps');
      assert.ok(await log().undo(second)); assert.equal(await value(2), 3, 'back'); assert.equal(await value(1), 100, 'the first stands'); assert.ok(!marks.of(ds.id), 'no marks left');
      const again = (await log().list()).entries.find((e) => e.id === first.id); assert.equal(await log().undoable(again), 'steps', 'now the first is the last'); assert.ok(await log().undo(again)); assert.equal(await value(1), 10);
      await run('apply_operation', edit(ds.id, 3, 300)); const third = await newest('apply_operation'); await D.require('data/recipes').apply(ds.id, 'edit_cell', { rowid: 1, column: 'antal', value: '7' });
      assert.equal(await log().undoable(third), null, 'the person has changed it since'); assert.equal(await log().undo(third), false); assert.equal(await value(3), 300);
      const made = await run('copy_dataset', { dataset: ds.id, name: 'Ångerkopia' }); assert.ok(made.ok, made.error); const copy = await newest('copy_dataset'); ids.push(...copy.made.map((x) => x.id));
      assert.ok(copy.made.length === 1 && copy.made[0].name === 'Ångerkopia', JSON.stringify(copy)); assert.equal(await log().undoable(copy), 'made'); assert.ok(await log().undo(copy)); assert.ok((await datasets.get(copy.made[0].id)).trashed, 'in the trash');
    } finally { marks.clear(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('ai log: full, it lets go of what only read first and says what it has let go of; a run cut off by a reload is said to be', async (assert) => {
    await D.ensure(['flows']); const l = log(); await l.clear(); const was = Object.assign({}, l.tuning); const heard = []; const off = l.subscribe((type, x) => { if (type === 'dropped') heard.push(x); });
    try {
      l.tuning.max = 4; l.tuning.every = 1; const put = (writes) => { const e = l.begin({ name: writes ? 'x_write' : 'x_read', title: 'x', args: {}, by: { way: 'bridge' }, writes }); l.end(e, { state: 'done' }); };
      for (const w of [true, false, false, true, false]) put(w); await wait(30); let got = await waitFor(async () => { const r = await l.list(); return r.total === 4 && r.dropped && r; }, 4000, 'trimmed');
      assert.ok(got.entries.filter((e) => e.writes).length === 2 && got.dropped.read === 1 && got.dropped.wrote === 0, JSON.stringify(got.dropped));
      for (let i = 0; i < 4; i++) put(true); got = await waitFor(async () => { const r = await l.list(); return r.total === 4 && r.dropped.wrote === 2 && r; }, 4000, 'changes let go of');
      assert.ok(heard.some((x) => x.now > 0) && got.dropped.until, 'and said: ' + JSON.stringify(heard));
      const idb = D.require('platform/storage/idb'); const row = got.entries[0]; await idb.setSetting(l.PREFIX + row.id, Object.assign({}, row, { state: 'running' })); assert.equal((await l.list()).entries[0].state, 'lost');
    } finally { Object.assign(l.tuning, was); off(); await l.clear(); }
    assert.ok((await l.list()).total === 0 && !(await l.list()).dropped, 'emptied');
    return 'ok';
  });

  test('ai at work: the top bar says the mode and the command, the view follows, and Stopp ends it and closes the way in', async (assert) => {
    const ds = await table('Följtabell'); const other = await table('Den egna'); let turnedOff = 0;
    try {
      await withApp(async (shell, root) => {
        const pill = root.querySelector('[data-ai-work]'); assert.ok(pill.hidden, 'nobody at work'); const main = pill.querySelector('[data-ai-open]'); assert.ok(main.getAttribute('aria-label') === t('ailog.open.tip') && main.getAttribute('data-tip') === t('ailog.open.tip'), 'the button has a name at rest too');
        shell.store.set({ selectedId: other.id }); await shell.activate('hantera');
        let answer = /** @type {any} */ (null); const asked = new Promise((r) => { answer = r; });
        const going = run('apply_operation', edit(ds.id, 1, 42), { approve: () => asked });
        await waitFor(() => pill.getAttribute('data-ai-work') === 'asking', 5000, 'asking'); assert.ok(!pill.hidden && pill.textContent.includes(t('mode.bearbeta')), pill.textContent);
        await waitFor(() => shell.store.get().mode === 'bearbeta' && shell.store.get().selectedId === ds.id, 8000, 'the view there before the answer');
        assert.ok(root.querySelector('.dm-mode-btn[data-mode="bearbeta"][data-ai-here]'), 'the mode marked');
        const line = root.querySelector('[data-ai-line]'); const seen = [pill.querySelector('.dm-tb-ai-words'), line].filter((x) => x.getBoundingClientRect().width > 0); assert.equal(seen.length, 1, 'the command in words is seen in one place'); assert.equal(line.textContent, pill.querySelector('.dm-tb-ai-words').textContent); assert.equal(main.getAttribute('aria-label'), pill.querySelector('.dm-tb-ai-words').textContent, 'and is the name');
        answer(true); assert.ok((await going).ok);
        const tr = await waitFor(() => { const row = root.querySelector('dm-table .dm-tr[data-change="changed"]'); const cell = row && row.querySelector('.dm-td[data-change="changed"]'); return cell && cell.textContent === '42' ? row : null; }, 8000, 'the row marked, with its new value'); assert.ok(tr.querySelector('.dm-td[data-change="changed"]').textContent === '42' && tr.textContent.includes(t('compare.kind.label.changed')), 'the cell, and the change in words: ' + tr.textContent);
        await waitFor(() => pill.getAttribute('data-ai-work') === 'marks', 5000, 'at rest'); assert.ok(main.getAttribute('aria-label').includes(t('ailog.n.changed.one')) && main.getAttribute('aria-label') === main.getAttribute('data-tip'), 'the numbers in words: ' + main.getAttribute('aria-label')); assert.ok(pill.textContent.includes('~1') && root.querySelector('[data-ai-spoken]').getAttribute('aria-live') === 'polite', pill.textContent);
        pill.querySelector('[data-ai-marks-clear] button').click(); await waitFor(() => pill.hidden && !root.querySelector('dm-table .dm-tr[data-change]'), 5000, 'the marks gone');
        // What the person has written in the workspace holds the view.
        // Its own table first: the one before it stands there until then, and what is written in a view that is drawn anew is gone with it (Safari draws later).
        shell.store.set({ selectedId: other.id }); await waitFor(() => { const x = root.querySelector('.dm-center dm-table'); const text = (x && x.textContent) || ''; return text.includes('10') && !text.includes('42'); }, 5000, 'the table'); await wait(300); const field = document.createElement('input'); shell.slots.center.appendChild(field); field.focus(); field.value = 'halvskrivet'; field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        assert.equal(shell.aiWork.busy(), 'written'); assert.ok((await run('apply_operation', edit(ds.id, 1, 43))).ok); await wait(150); assert.ok(field.isConnected, 'what was written stands, for no view is drawn anew');
        assert.equal(shell.store.get().selectedId, other.id, 'not taken from the person'); field.remove(); marks.clear();
        // Stopp.
        const off = log().onStop(() => { turnedOff++; }); let refuse = /** @type {any} */ (null);
        const held = run('apply_operation', edit(ds.id, 1, 44), { approve: () => new Promise((r) => { refuse = r; }) }); await waitFor(() => refuse, 5000, 'asked');
        pill.querySelector('[data-ai-stop] button').click(); refuse(true); const out = await held; off();
        assert.ok(!out.ok && turnedOff === 1, JSON.stringify(out)); assert.equal((await newest('apply_operation')).state, 'stopped');
        // A comparison of two versions says how far it has come, and Stopp reaches the work in Python (P-2978).
        await D.ensure(['engines', 'recipes']); const ops = D.require('data/ifc-ops'); const { bridge: python } = D.require('data/python-bridge'); const real = ops.coreRead; const state = python.state; const versions = /** @type {any[]} */ ([]);
        try {
          for (const name of ['Före', 'Efter']) versions.push(await datasets.create({ name: 'Jämförd ' + name, columns: [{ name: 'id', type: 'integer' }], rows: [[1]], kind: 'model' }));
          let given = /** @type {any} */ (null); python.state = 'ready'; ops.coreRead = (_name, _ids, _args, o) => new Promise((_ok, no) => { given = o; o.signal.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' }))); });
          const long = run('compare_versions', { a: versions[0].id, b: versions[1].id }); await waitFor(() => given, 5000, 'the comparison begun'); given.onProgress({ done: 425, total: 1000 });
          const words = () => [pill.querySelector('.dm-tb-ai-words'), line].map((x) => (x ? x.textContent : '')).join(' ') + main.getAttribute('aria-label'); await waitFor(() => /42\s%/.test(words()), 5000, 'how far: ' + words());
          pill.querySelector('[data-ai-stop] button').click(); const ended = await long; assert.ok(!ended.ok && ended.error === t('python.interrupted'), JSON.stringify(ended));
          const e = await newest('compare_versions'); assert.ok(e.state === 'stopped' && !('far' in (await D.require('platform/storage/idb').getSetting(log().PREFIX + e.id, {}))), JSON.stringify(e));
        } finally { ops.coreRead = real; python.state = state; for (const v of versions) await datasets.remove(v.id); }
        // A flow that was stopped is told as such, not as a fault.
        const stopper = new AbortController(); setTimeout(() => stopper.abort(), 200); await D.require('data/flows').run({ id: 'x-stoppad', name: 'Stoppat flöde', steps: [{ type: 'repeat', id: 'u', params: { until: 'round >= 50', wait_seconds: 1, max_rounds: 50 }, steps: [{ type: 'command', params: { command: 'list_datasets', args: {} } }] }] }, { signal: stopper.signal });
        const said = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).find((x) => x.textContent.includes('Stoppat flöde')), 5000, 'told'); assert.equal(said.getAttribute('data-kind'), 'info', said.outerHTML.slice(0, 200));
        // Turned off, the view stays; only a switch for the person does it.
        shell.store.set({ selectedId: other.id }); shell.aiWork.setFollow(false); await run('apply_operation', edit(ds.id, 1, 45)); await wait(100); assert.equal(shell.store.get().selectedId, other.id); shell.aiWork.setFollow(true);
      });
    } finally { await datasets.remove(ds.id); await datasets.remove(other.id); }
    return 'ok';
  }, 60000);

  test('ai log: what an operation would change in a table is said before the yes, tried on a copy; what cannot be tried so is not', async (assert) => {
    await D.ensure(['flows']); const ds = await table('Förslagstabell'); const seen = /** @type {any[]} */ ([]);
    const value = async () => (await (await datasets.ensureOpen(ds.id)).engine.exec('select antal from data order by rowid'))[0].values.map((r) => r[0]);
    const ask = (operation, params) => run('apply_operation', { dataset: ds.id, operation, params: JSON.stringify(params) }, { approve: async () => { seen.push(await waitFor(() => marks.showing(ds.id), 1500).catch(() => null)); return false; } });
    try {
      await ask('edit_cell', { rowid: 2, column: 'antal', value: '33' }); let p = seen.pop(); assert.ok(p && p.proposed && p.kinds[2] === 'changed' && p.cells[2].join() === 'antal' && p.n.changed === 1, JSON.stringify(p));
      assert.deepEqual(p.samples, [{ row: 'Borås', column: 'antal', from: 3, to: 33 }], 'the cell as it is and would be'); assert.ok(!marks.showing(ds.id), 'gone with the no');
      await ask('drop_columns', { columns: ['antal'] }); p = seen.pop(); assert.ok(p && p.gone.join() === 'antal', JSON.stringify(p));
      assert.deepEqual(await value(), [10, 3, 5], 'nothing done'); assert.deepEqual((await datasets.columns(ds.id)).map((c) => c.name), ['kommun', 'antal']);
      const changes = D.require('data/ai-changes'); assert.equal(await changes.tried(ds.id, 'edit_cell', { rowid: 1, column: 'antal', value: '10' }), null, 'no change is no proposal');
    } finally { marks.clear(); await datasets.remove(ds.id); }
    return 'ok';
  });

  test('ai log: the dialog says the cells, and closes when the one who asked has stopped', async (assert) => {
    const ds = await table('Dialogtabell'); const gone = new AbortController(); const { approve } = D.require('ui/approve');
    try {
      const going = run('apply_operation', edit(ds.id, 2, 33), { signal: gone.signal, approve: (cmd, args) => approve(cmd, args, { source: 'bridge', signal: gone.signal }) });
      const list = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-approve-cells]:not([hidden])'), 8000, 'the cells')); assert.ok(list.textContent.includes(t('approve.proposal.cell', { row: 'Borås', column: 'antal', from: '3', to: '33' })), list.textContent);
      gone.abort(); await waitFor(() => !document.querySelector('dialog[open]'), 3000, 'the dialog closed'); const out = await going; assert.ok(!out.ok); assert.equal((await newest('apply_operation')).state, 'stopped');
      assert.equal(await approve({ name: 'apply_operation' }, edit(ds.id, 2, 33), { signal: gone.signal }), false, 'and none is opened afterwards');
    } finally { marks.clear(); await datasets.remove(ds.id); }
    return 'ok';
  }, 30000);

  test('ai log: the person\'s code and flows are logged as their own, show nobody at work, and Stopp does not end them', async (assert) => {
    await D.ensure(['flows']); await log().clear(); const ds = await table('Egna körningar'); const flows = D.require('data/flows'); const l = log(); let atWork = -1; const heard = l.subscribe((type) => { if (type === 'begin') atWork = Math.max(atWork, l.running().length); });
    try {
      const own = await D.require('data/commands').run('apply_operation', edit(ds.id, 1, 11), { approve: yes, by: { way: 'code', name: 'python' } }); assert.ok(own.ok, own.error); const code = await newest('apply_operation');
      assert.ok(code.own && code.by.way === 'code' && code.by.name === 'python' && code.changed.changed === 1 && !marks.of(ds.id), JSON.stringify(code)); assert.equal(await l.undoable(code), 'steps', 'taken back from the log as an AI\'s');
      const step = (value) => ({ type: 'command', params: { command: 'apply_operation', args: edit(ds.id, 3, value) } });
      const r = await flows.run({ id: 'x-egna', name: 'Mitt flöde', steps: [step(50)] }, {}); assert.ok(r.ok, JSON.stringify(r)); await waitFor(async () => { const e = await newest('run_flow'); return e && e.state === 'done'; }, 4000, 'the flow logged');
      const list = (await l.list()).entries; const flow = list.find((e) => e.command === 'run_flow'); const inner = list.find((e) => e.command === 'apply_operation' && e.parent === flow.id);
      assert.ok(flow.own && flow.by.way === 'flow' && flow.title.includes('Mitt flöde') && inner && inner.own && inner.approved !== false, JSON.stringify(list)); assert.equal(atWork, 0, 'nobody at work'); assert.ok(!marks.of(ds.id));
      // Stopp is the AI's.
      let answer = /** @type {any} */ (null); const held = D.require('data/commands').run('apply_operation', edit(ds.id, 1, 12), { by: { way: 'code', name: 'r' }, approve: () => new Promise((res) => { answer = res; }) });
      await waitFor(() => answer, 4000, 'asked'); l.stop(); answer(true); assert.ok((await held).ok, 'their own goes on');
      // The steps of a plan an AI runs stand under it, and are the AI's.
      const plan = await run('run_plan', { name: 'AI-plan', steps: JSON.stringify([step(60)]) }); assert.ok(plan.ok, plan.error); await D.require('data/commands').looked(); const after = (await l.list()).entries; const p = after.find((e) => e.command === 'run_plan');
      assert.ok(!p.own && after.some((e) => e.parent === p.id && !e.own && e.by.name === 'Provprogrammet') && after.filter((e) => e.command === 'run_flow').length === 1, JSON.stringify(after.slice(0, 3)));
    } finally { heard(); marks.clear(); await datasets.remove(ds.id); }
    return 'ok';
  }, 30000);

  test('ai at work: on a phone the words, the numbers and the log\'s buttons stay within the window, and a panel over the workspace gives way', async (assert) => {
    const ds = await table('Telefontabell'); const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:-20000px; width:390px; height:844px; border:0';
    try {
      await withApp(async (shell, root) => {
        let answer = /** @type {any} */ (null); const going = run('apply_operation', edit(ds.id, 1, 42), { approve: () => new Promise((r) => { answer = r; }) }); await waitFor(() => answer && root.querySelector('[data-ai-work="asking"] .dm-tb-ai-words'), 5000, 'asked');
        assert.ok(root.querySelector('.dm-tb-ai-words').textContent.includes('Telefontabell'), 'the words name the dataset'); const asking = root.querySelector('.dm-topbar').outerHTML;
        answer(true); assert.ok((await going).ok); await waitFor(() => root.querySelector('[data-ai-work="marks"]'), 5000, 'at rest'); const marked = root.querySelector('.dm-topbar').outerHTML;
        shell.el.setAttribute('data-right', 'sheet'); await shell.showAiLog(); assert.equal(shell.el.getAttribute('data-right'), 'closed', 'the inspector does not lie over the log'); const head = root.querySelector('.dm-drawer-head').outerHTML;
        const unmark = root.querySelector('[data-ai-log-unmark]'); assert.ok(!unmark.closest('[hidden]'), 'the marks are taken away from the log too');
        const css = ['tokens', 'base', 'components'].map((n) => 'src/ui/design/' + n + '.css').concat('src/ui/shell/shell.css').map((p) => `<link rel="stylesheet" href="${new URL('../' + p, location.href).href}">`).join('');
        frame.srcdoc = `<!doctype html>${css}<body style="margin:0">${asking}${marked}<section class="dm-drawer">${head}</section><div class="dm-dialog"><span class="dm-tb-ai-counts"><span data-change="added">+1</span><span data-change="changed">~1</span></span></div>`;
        await new Promise((r) => { frame.onload = r; document.body.append(frame); }); const page = /** @type {Document} */ (frame.contentDocument); const bars = page.querySelectorAll('.dm-topbar');
        const within = (el, what, width = 390) => { const r = el.getBoundingClientRect(); assert.ok(r.width > 0 && r.left >= -0.5 && r.right <= width + 0.5, `${what}: ${r.left} to ${r.right}`); };
        within(bars[0].querySelector('[data-ai-stop]'), 'Stopp'); assert.deepEqual(Array.from(bars, (x) => x.querySelector('.dm-tb-save').getBoundingClientRect().width > 0), [false, true], 'Stopp has the saved mark\'s place while it stands'); for (const b of page.querySelectorAll('.dm-drawer-head :is(button, dm-switch)')) if (!b.closest('[hidden]')) within(b, 'in the log\'s head ' + b.outerHTML.slice(0, 80));
        const top = page.querySelector('.dm-drawer-head').getBoundingClientRect(); for (const b of page.querySelectorAll('.dm-drawer-head :is(button, dm-switch)')) if (!b.closest('[hidden]')) assert.ok(b.getBoundingClientRect().bottom <= top.bottom + 1, 'the head holds its rows, above the log: ' + b.getBoundingClientRect().bottom + ' in ' + top.bottom);
        for (const name of ['undo-last', 'marks-clear']) assert.equal(bars[1].querySelector(`[data-ai-${name}]`).getBoundingClientRect().width, 0, name + ' is in the log on a phone'); within(bars[1].querySelector('.dm-tb-ai-counts'), 'the number');
        for (const n of page.querySelectorAll('.dm-dialog [data-change]')) assert.ok(n.getBoundingClientRect().width > 0, 'the dialog keeps every number');
        frame.style.width = '768px'; await waitFor(() => page.documentElement.clientWidth === 768, 3000, 'a tablet'); within(bars[1].querySelector('.dm-tb-ai-counts'), 'the number on a tablet', 768);
        shell.toggle('drawer'); shell.el.setAttribute('data-right', 'sheet'); shell.toggle('drawer'); assert.equal(shell.el.getAttribute('data-right'), 'closed', 'nor when the log is opened from elsewhere');
        unmark.querySelector('button').click(); await waitFor(() => unmark.closest('[hidden]') && !marks.ids().length, 5000, 'the marks gone'); shell.toggle('drawer');
      });
    } finally { frame.remove(); await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('ai at work: what the AI does is said on a line that covers nothing one works with, at any width, and moves nothing above it or below (P-2913)', async (assert) => {
    const ds = await table('En tabell med ett ganska långt namn'); const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:-20000px; width:1400px; height:900px; border:0'; const said = [];
    try {
      await withApp(async (shell, root) => {
        shell.store.set({ selectedId: ds.id }); shell.aiWork.setFollow(false); await shell.activate('hantera'); await waitFor(() => root.querySelector('.dm-left input') && root.querySelector('.dm-center :is(h1, h2)'), 8000, 'Hantera');
        let answer = /** @type {any} */ (null); const going = run('apply_operation', edit(ds.id, 1, 42), { approve: () => new Promise((r) => { answer = r; }) }); await waitFor(() => answer && !root.querySelector('[data-ai-line]').hidden, 5000, 'asked');
        const html = shell.el.outerHTML; answer(false); await going; const css = ['tokens', 'base', 'components'].map((n) => 'src/ui/design/' + n + '.css').concat('src/ui/shell/shell.css').map((p) => `<link rel="stylesheet" href="${new URL('../' + p, location.href).href}">`).join('');
        frame.srcdoc = `<!doctype html>${css}<body style="margin:0">${html}`; await new Promise((r) => { frame.onload = r; document.body.append(frame); }); const page = /** @type {Document} */ (frame.contentDocument); const view = /** @type {any} */ (frame.contentWindow);
        const bar = page.querySelector('.dm-topbar'); const el = page.querySelector('.dm-shell'); const line = /** @type {HTMLElement} */ (page.querySelector('[data-ai-line]')); if (!/dm-fit-/.test(bar.className)) bar.classList.add('dm-fit-4');
        /** What is seen of an element: its box within every ancestor that cuts it off. */
        const box = (/** @type {Element} */ x) => { let { left, top, right, bottom } = x.getBoundingClientRect(); for (let a = x.parentElement; a; a = a.parentElement) if (view.getComputedStyle(a).overflow !== 'visible') { const r = a.getBoundingClientRect(); left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom); } return { left, top, right, bottom }; };
        for (const [w, h, left] of /** @type {Array<[number, number, string]>} */ ([[1400, 900, 'open'], [768, 1024, 'open'], [390, 844, 'closed'], [390, 844, 'sheet']])) {
          frame.style.width = w + 'px'; frame.style.height = h + 'px'; el.setAttribute('data-left', left); await waitFor(() => page.documentElement.clientWidth === w, 3000, String(w)); await wait(200);
          const all = Array.from(page.querySelectorAll('button, input, select, textarea, a, h1, h2, h3, [role="tab"], .dm-tree-row, .dm-view-bar')).filter((x) => !line.contains(x)); const at = () => all.map((x) => { const b = box(x); return b.right - b.left > 1 && b.bottom - b.top > 1 ? b : null; });
          line.hidden = true; const before = at(); line.hidden = false; const now = at(); const l = box(line); const name = `${w} ${left}`; assert.ok(l.right - l.left > w * 0.9 && l.bottom - l.top > 12 && l.left >= 0 && l.right <= w + 0.5 && l.bottom <= h + 0.5, name + ': the line is seen ' + JSON.stringify(l)); assert.equal(page.querySelectorAll('.dm-tb-ai-words').length, 1); assert.equal(page.querySelector('.dm-tb-ai-words').getBoundingClientRect().width, 0, name + ': said once');
          let n = 0; for (let i = 0; i < all.length; i++) { const b = now[i]; if (!b) continue; n++; const over = [Math.min(b.right, l.right) - Math.max(b.left, l.left), Math.min(b.bottom, l.bottom) - Math.max(b.top, l.top)]; assert.ok(over[0] <= 0.5 || over[1] <= 0.5, `${name}: covers ${all[i].outerHTML.slice(0, 160)} by ${over}`); const was = before[i]; if (was) assert.ok(Math.abs(was.top - b.top) < 1 && Math.abs(was.left - b.left) < 1, `${name}: moves ${all[i].outerHTML.slice(0, 160)} from ${was.top} to ${b.top}`); }
          assert.ok(n > 10, name + ': ' + n + ' things to work with'); said.push(name + ': ' + n);
        }
      });
    } finally { shellFollow(); frame.remove(); await datasets.remove(ds.id); }
    return said.join(', ');
  }, 60000);

  test('ai log: the tab beside the events lists the commands, shows where, undoes and empties', async (assert) => {
    await D.ensure(['flows']); await log().clear(); const ds = await table('Fliktabell');
    try {
      await withApp(async (shell, root) => {
        await run('apply_operation', edit(ds.id, 2, 77)); await newest(); marks.clear(); await shell.activate('hantera');
        await shell.showAiLog(); const host = root.querySelector('.dm-ailog-host'); const row = await waitFor(() => host.querySelector('[data-ai-entry="apply_operation"]'), 5000, 'the row');
        assert.ok(!host.hidden && root.querySelector('.dm-log').hidden && shell.el.getAttribute('data-drawer') === 'open', 'the log open on the tab');
        assert.ok(row.textContent.includes('Fliktabell') && row.textContent.includes('Provprogrammet 1.2') && row.textContent.includes(t('ailog.n.changed', { n: 1 })) && row.textContent.includes(t('ailog.state.done')), row.textContent);
        row.querySelector('[data-ai-show] button').click(); await waitFor(() => shell.store.get().mode === 'bearbeta' && shell.store.get().selectedId === ds.id, 8000, 'shown');
        row.querySelector('[data-ai-undo] button').click(); await waitFor(() => host.querySelector('[data-ai-entry="apply_operation"][data-state="undone"]'), 8000, 'undone');
        assert.ok(!host.querySelector('[data-ai-undo]'), 'nothing more to undo');
        // Saved as a file: the texts go through the review, and a cell cannot be a formula.
        const files = D.require('platform/files'); const real = files.download; let saved = /** @type {any} */ (null); files.download = (blob, name) => { saved = { blob, name }; };
        try { assert.ok(await shell.aiLogView.saveFile()); assert.ok(/\.csv$/.test(saved.name) && (await saved.blob.text()).includes('"apply_operation"'), saved.name); } finally { files.download = real; }
        root.querySelector('[data-ai-log-clear] button').click(); const ask = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the question'); Array.from(ask.querySelectorAll('button')).find((b) => b.textContent.trim() === t('ailog.clear')).click();
        await waitFor(() => !host.querySelector('[data-ai-entry]') && host.textContent.includes(t('ailog.empty')), 5000, 'emptied');
        shell.logTabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'events' } })); assert.ok(!root.querySelector('.dm-log').hidden && host.hidden, 'the events again');
        shell.toggle('drawer');
      });
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('ai marks: new, changed and removed places on the map, each with a line of its own, and the objects of a model', async (assert) => {
    const map = await datasets.create({ name: 'Märkkarta', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['A', '{"type":"Point","coordinates":[15,60]}'], ['B', '{"type":"Point","coordinates":[15.1,60]}'], ['C', '{"type":"Point","coordinates":[15.2,60]}']] });
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'marken.ifc' });
    const wall = (n, x) => m.add(`IFCWALL('${m.G()}',$,'${n}',$,$,#${m.place(x)},#${m.box(3, 0.2, 2.5)},$,$)`); const [a, b] = [wall('Vägg A', 0), wall('Vägg B', 6)]; m.contain(m.storeys[0], [a, b]);
    const model = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Märkhus');
    try {
      await withApp(async (shell, root) => {
        shell.store.set({ selectedId: map.id }); await shell.activate('bearbeta'); await waitFor(() => root.querySelector('.dm-ol'), 15000, 'the map'); const tabs = root.querySelector('.dm-center');
        marks.add(map.id, { by: 'rows', kinds: { 1: 'added', 2: 'changed' }, removed: [{ id: 9, name: 'D', place: { type: 'Point', coordinates: [15.3, 60] } }] });
        const el = await waitFor(() => tabs.querySelector('[data-ai-marks]'), 10000, 'marks on the map'); assert.equal(el.getAttribute('data-ai-marks'), 'added:1 changed:1 removed:1');
        marks.clear(map.id); await waitFor(() => !tabs.querySelector('[data-ai-marks]'), 5000, 'and off');
        // A change asked for shows where it would be while the dialog stands, moved aside; refused, nothing is left.
        const ask = D.require('ui/approve').approve; const going = run('change_layer', { dataset: map.id, steps: JSON.stringify([{ tool: 'delete_feature', arguments: { id: '1', confirm: true } }]), note: null }, { approve: (c, a) => ask(c, a, { source: 'bridge' }) });
        const dlg = await waitFor(() => document.querySelector('dialog[open][data-beside]'), 15000, 'the dialog aside'); assert.ok(dlg.querySelector('[data-approve-proposal]').textContent.includes(t('ailog.n.removed', { n: 1 })), dlg.textContent.slice(0, 300));
        await waitFor(() => tabs.querySelector('[data-ai-marks="added:0 changed:0 removed:1"]'), 5000, 'the proposal on the map');
        Array.from(dlg.querySelectorAll('button')).find((b) => b.textContent.trim() === t('common.cancel')).click(); assert.ok(!(await going).ok); await waitFor(() => !tabs.querySelector('[data-ai-marks]'), 5000, 'gone with the refusal');
        // The model: colours in 3D, and the changes in words in its table and structure.
        shell.store.set({ selectedId: model.id }); await waitFor(() => root.querySelector('.dm-model-head'), 15000, 'the model');
        marks.add(model.id, { by: 'elements', kinds: { [a]: 'added', [b]: 'changed' }, removed: [{ id: 0, guid: 'x', typ: 'IfcDoor', namn: 'Dörr', vaning: 'Plan 1' }] });
        const seen = await waitFor(() => shell.store.get().compareChanges, 5000, 'published'); assert.ok(seen.ai && seen.kinds[a] === 'added' && seen.others[0].kind === 'removed', JSON.stringify(seen));
        await waitFor(() => { const p = root.querySelector('[data-ai-work="marks"]'); return p && p.textContent.includes('+1'); }, 5000, 'counted in the top bar');
        marks.clear(model.id); await waitFor(() => !shell.store.get().compareChanges, 5000, 'gone');
        // What is asked for: the candidate file drawn with its new object while the person decides, and the model as it is again when it is refused.
        const host = () => { const x = root.querySelector('.dm-model-host:not(.dm-model-plan)'); return x && x._dmModel; }; await waitFor(() => host() && host().shownIds().length === 2, 30000, 'the model drawn');
        const third = wall('Vägg C', 12); m.contain(m.storeys[0], [third]); const bytes = new Uint8Array(await m.file().arrayBuffer());
        marks.propose(model.id, { by: 'elements', kinds: { [third]: 'added' }, removed: [], bytes }); await waitFor(() => host() && host().shownIds().map(Number).includes(third), 30000, 'the proposal drawn');
        marks.propose(model.id, null); await waitFor(() => host() && host().shownIds().length === 2 && !host().shownIds().map(Number).includes(third), 30000, 'the model again');
        // With one object shown alone it stays alone, beside what is asked for, and is alone again after (P-2884).
        const alone = () => root.querySelector('.dm-model-host:not(.dm-model-plan) canvas').getAttribute('data-model-shown'); await D.require('data/open-in').open({ store: shell.store, shell }, model.id, { openElement: { datasetId: model.id, id: a, ids: [a] } }, 'look'); await waitFor(() => root.querySelector('.dm-right').textContent.includes('Vägg A'), 10000, 'chosen: ' + root.querySelector('.dm-right').textContent.slice(0, 200)); await waitFor(() => host(), 10000, 'drawn');
        root.querySelector('[data-model-isolate] button').click(); await waitFor(() => alone() === '1', 10000, 'one alone');
        marks.propose(model.id, { by: 'elements', kinds: { [third]: 'added' }, removed: [], bytes }); await waitFor(() => host() && host().shownIds().map(Number).includes(third), 30000, 'the proposal beside it'); assert.ok(!host().shownIds().map(Number).includes(b), 'the hidden stays hidden: ' + host().shownIds());
        marks.propose(model.id, null); await waitFor(() => host() && host().shownIds().map(Number).join() === String(a), 30000, 'alone again');
      });
    } finally { await datasets.remove(map.id); await datasets.remove(model.id); }
    return 'ok';
  }, 90000);
})();

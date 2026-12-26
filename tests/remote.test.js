// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Styrning utifrån (api/remote, F30 a): the page tells a fake bridge its commands and polls for queued ones, a reading
 * command runs at once, a writing command waits for the person's approval and a refusal goes back, a plan runs once as a flow with
 * its files kept in the app, a plan with a step the app lacks is refused, a cancel from the program removes a queued command and
 * stops a running plan (F37 b), the bridge's one-time link connects an AI chat after a yes and never keeps its code (P-2834), a bridge without --allow-commands is told, and the switch off stops the polling. Nothing touches the
 * net: the bridge is a transport function.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url');
  const { test } = D.require('tests/harness');
  const bridge = D.require('api/bridge');
  const remote = D.require('api/remote');
  const commands = D.require('data/commands');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /** A bridge with the command queue of tools/db_bridge.py 2.6.0, answering a poll at once (as the PowerShell bridge does). */
  function fakeBridge(options = {}) {
    const srv = { token: 'hemlig-token', commands: options.commands !== false, catalog: null, queue: [], items: new Map(), calls: [], seq: 0, code: '', clients: [], client: null };
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    srv.enqueue = (name, args) => { const id = 'c' + (++srv.seq); srv.items.set(id, { id, name, args, state: 'queued' }); srv.queue.push(id); return id; };
    srv.transport = async (url, init) => {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : {};
      srv.calls.push({ path: u.pathname, body, ...(init.waits ? { waits: true } : {}) });
      if (u.pathname === '/pair') { const ok = !!srv.code && body.code === srv.code; if (ok) srv.code = ''; srv.pairedWith = (init.headers || {}).Authorization || ''; return ok ? json(200, { token: srv.token }) : json(403, { error: 'Länken har redan använts' }); }
      if ((init.headers || {}).Authorization !== 'Bearer ' + srv.token) return json(401, { error: 'Fel eller saknad token' });
      if (u.pathname === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.6.0', platform: 'linux', allowWrite: false, kinds: ['sqlite'], maxRows: 100000, fetch: true, commands: srv.commands });
      if (u.pathname.startsWith('/commands') && !srv.commands) return json(403, { error: 'Bryggan startades utan --allow-commands' });
      if (u.pathname === '/commands/catalog') { if (init.method === 'POST') { srv.catalog = body.commands; return json(200, { registered: srv.catalog.length }); } return json(200, { connected: !!srv.catalog, commands: srv.catalog || [], queued: srv.queue.length }); }
      if (u.pathname === '/commands/next') { const id = srv.queue.shift(); if (!id) return json(200, { clients: srv.clients }); const it = srv.items.get(id); it.state = 'running'; return json(200, { id, name: it.name, args: it.args, client: srv.client, clients: srv.clients }); }
      if (u.pathname === '/chat') return json(200, { url: u.origin + '/mcp', key: 'nyckel-for-mcp', clients: srv.clients });
      const result = /^\/commands\/([^/]+)\/result$/.exec(u.pathname);
      if (result && init.method === 'POST') { const it = srv.items.get(decodeURIComponent(result[1])); if (!it) return json(404, { error: 'Okänt kommando' }); Object.assign(it, { cancelled: it.state === 'cancelling', state: 'done', ok: body.ok, result: body.result, error: body.error }); return json(200, { id: it.id, state: 'done' }); }
      const one = /^\/commands\/([^/]+)$/.exec(u.pathname);
      if (one && init.method !== 'POST') { const it = srv.items.get(decodeURIComponent(one[1])); return it ? json(200, { id: it.id, name: it.name, state: it.state, ok: it.ok, result: it.result, error: it.error, cancelled: !!it.cancelled }) : json(404, { error: 'Okänt kommando' }); }
      return json(404, { error: 'Okänd sökväg ' + u.pathname });
    };
    srv.done = (id) => { const it = srv.items.get(id); return it && it.state === 'done' ? it : null; };
    /** POST /commands/<id>/cancel as the bridges answer it: 200 queued and gone, 202 running and marked, 409 done, 404 unknown. */
    srv.cancel = (id) => {
      const it = srv.items.get(id);
      if (!it) return 404;
      if (it.state === 'queued') { srv.queue = srv.queue.filter((x) => x !== id); Object.assign(it, { state: 'cancelled', cancelled: true, ok: false, error: 'Avbrutet' }); return 200; }
      if (it.state === 'running' || it.state === 'cancelling') { it.state = 'cancelling'; return 202; }
      return 409;
    };
    return srv;
  }
  async function table(name) {
    const meta = await datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 3]] });
    created.push(meta.id);
    return meta;
  }

  test('remote: with the switch on the page registers its commands with the bridge, runs what is queued, asks before a writing command and runs a plan once', async (assert) => {
    const srv = fakeBridge();
    bridge.setTransport(srv.transport);
    const asked = []; let approveAnswer = false; let confirmed = 0;
    remote.setAsker({ confirm: async () => { confirmed++; return true; }, approve: async (cmd, args, options) => { asked.push([cmd.name, args.operation || args.name || '', options && options.source]); return approveAnswer; }, log: () => {} });
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token);
      assert.equal(remote.status().on, false, 'off at the start');
      assert.equal(await remote.setOn(true), true, 'turned on after the confirmation');
      assert.equal(confirmed, 1, 'asked once');
      await waitFor(() => remote.status().connected, 5000, 'connected to the bridge');
      assert.ok(Array.isArray(srv.catalog) && srv.catalog.length >= 20 && srv.catalog.some((c) => c.name === 'run_plan' && c.writes === true), 'the commands registered: ' + (srv.catalog || []).length);
      const meta = await table('Styrningsprov');
      // A command that reads runs at once.
      const id1 = srv.enqueue('read_rows', { dataset: meta.id, columns: ['kommun'], filters: null, order_by: 'kommun', descending: null, limit: null, offset: null });
      const r1 = await waitFor(() => srv.done(id1), 8000, 'the reading command answered');
      assert.ok(r1.ok, r1.error);
      assert.deepEqual(r1.result.rows, [['Ale'], ['Borås']], 'the rows back through the bridge');
      assert.deepEqual(asked, [], 'nothing asked for a reading command');
      // A command that writes waits for the person; a refusal goes back as the error.
      const id2 = srv.enqueue('apply_operation', { dataset: meta.id, operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'n' }) });
      const r2 = await waitFor(() => srv.done(id2), 8000, 'the writing command answered');
      assert.equal(r2.ok, false); assert.ok(/rename_column|apply_operation/.test(r2.error), 'the refusal: ' + r2.error);
      assert.deepEqual(asked, [['apply_operation', 'rename_column', 'bridge']], 'asked once, naming the bridge as the source');
      assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['kommun', 'antal'], 'nothing changed');
      // A plan runs once as a flow when approved, and its file stays in the app until fetched.
      approveAnswer = true;
      const steps = [{ type: 'command', id: 'n', params: { command: 'list_datasets', args: {} } }, { type: 'if', params: { condition: 'n.datasets.length > 0' }, steps: [{ type: 'command', params: { command: 'export_dataset', args: { dataset: meta.id, format: 'csv' } } }], otherwise: [{ type: 'stop', params: { message: 'inga' } }] }];
      const id3 = srv.enqueue('run_plan', { name: 'Utifrån', steps: JSON.stringify(steps) });
      const r3 = await waitFor(() => srv.done(id3), 10000, 'the plan answered');
      assert.ok(r3.ok, r3.error);
      assert.ok(r3.result.ok && r3.result.files.length === 1 && /\.csv$/.test(r3.result.files[0]), 'the plan ran and made a file: ' + JSON.stringify(r3.result));
      assert.deepEqual(r3.result.steps.map((s) => s.path), ['1', '2', '2.1'], 'the steps as the flow logged them');
      assert.ok(commands.take(r3.result.files[0]), 'the file is in the app');
      assert.ok(!(await datasets.list()).some((d) => d.name === 'Utifrån'), 'nothing saved as a flow or dataset');
      // A plan with a step the app lacks is refused before anything runs.
      const id4 = srv.enqueue('run_plan', { name: 'Fel', steps: JSON.stringify([{ type: 'format_disk', params: {} }]) });
      const r4 = await waitFor(() => srv.done(id4), 8000, 'the bad plan answered');
      assert.equal(r4.ok, false); assert.equal(r4.error, t('flows.err.step.type', { type: 'format_disk' }));
      // An AI over MCP comes this way too: approving in a model is refused before the person is asked (ai/person-only).
      const askedBefore = asked.length;
      const id5 = srv.enqueue('model.set_approval', { dataset: meta.id, name: 'Etapp 1', status: 'Approved', ids: [1] });
      const r5 = await waitFor(() => srv.done(id5), 15000, 'the approval answered');
      assert.ok(!r5.ok && r5.error === t('commands.err.person') && asked.length === askedBefore, r5.error);
      assert.equal(remote.status().count, 5, 'five commands counted');
      // Only the asking is told as such: an answer and the catalogue are calls like any other (P-2916).
      assert.deepEqual(Array.from(new Set(srv.calls.filter((c) => c.waits).map((c) => c.path.replace(/c\d+/, 'x')))).sort().filter((x) => !['/commands/next', '/commands/x'].includes(x)), []); assert.ok(srv.calls.some((c) => c.path === '/commands/next') && srv.calls.every((c) => c.path !== '/commands/next' || c.waits));
      // Off: the polling stops, and what is queued afterwards stays in the queue.
      await remote.setOn(false);
      assert.equal(remote.status().on, false);
      await wait(700);
      const polls = srv.calls.filter((c) => c.path === '/commands/next').length;
      srv.enqueue('list_datasets', {});
      await wait(800);
      assert.equal(srv.calls.filter((c) => c.path === '/commands/next').length, polls, 'no more polling');
      assert.equal(srv.queue.length, 1, 'left in the queue');
      // A refused confirmation leaves it off.
      remote.setAsker({ confirm: async () => false, approve: async () => false, log: () => {} });
      assert.equal(await remote.setOn(true), false, 'not turned on without the confirmation');
    } finally {
      await remote.setOn(false);
      remote.setAsker(null);
      await bridge.disconnect().catch(() => {});
      bridge.setTransport(null);
    }
    return 'ok';
  }, 40000);

  test('remote: a picture goes to the program that asked after a yes in the app\'s dialog, and turning the control off ends the yes', async (assert) => {
    await D.ensure(['flows', 'plan', 'raster']); const srv = fakeBridge(); bridge.setTransport(srv.transport); const said = []; let hold = null;
    remote.setAsker({ confirm: async () => true, approve: async () => false, picture: async (what) => { said.push(what); return hold ? hold(what) : true; }, log: () => {} });
    const ring = [[15, 60], [15.002, 60], [15.002, 60.001], [15, 60.001], [15, 60]]; const meta = await datasets.create({ name: 'Bryggans karta', columns: [{ name: 'geometri', type: 'text' }], rows: [[JSON.stringify({ type: 'Polygon', coordinates: [ring] })]] }); created.push(meta.id);
    const draw = async () => { const id = srv.enqueue('render_map', { dataset: meta.id, bounds: null, background: null }); return waitFor(() => srv.done(id), 15000, 'the picture answered'); };
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token); await remote.setOn(true); await waitFor(() => remote.status().connected, 5000, 'connected');
      srv.client = { name: 'Claude Code', version: '2.1', session: 'a1' }; const one = await draw(); assert.ok(one.ok, one.error);
      assert.deepEqual([one.result.image.mime_type, one.result.image.base64 === said[0].image.base64, said[0].to, said[0].lasts], ['image/png', true, 'Claude Code', true]);
      assert.ok((await draw()).ok); assert.equal(said.length, 1, 'one yes for the connection');
      srv.client = { name: 'Claude Code', version: '2.1', session: 'b2' }; await draw(); assert.equal(said.length, 2, 'another connection of the same name');
      srv.client = { name: 'Claude Code', version: '2.1' }; await draw(); await draw(); assert.deepEqual([said.length, said[3].lasts], [4, false], 'a bridge that names no connection is asked every time');
      srv.client = { name: 'Claude Code', version: '2.1', session: 'a1' }; await remote.setOn(false); await remote.setOn(true); await waitFor(() => remote.status().connected, 5000, 'connected again');
      await draw(); assert.equal(said.length, 5, 'off and on: asked again');
      hold = async () => false; srv.client.session = 'c3'; const no = await draw(); assert.ok(!no.ok && no.error === t('pictures.err.refused') && !no.result, 'a no: ' + no.error);
      hold = async () => { await remote.setOn(false); return true; }; srv.enqueue('render_map', { dataset: meta.id, bounds: null, background: null }); await waitFor(() => said.length === 7, 8000, 'the last question'); await wait(500);
      assert.ok(!Array.from(srv.items.values()).at(-1).result, 'a yes after the control was turned off hands nothing out');
    } finally { await remote.setOn(false); remote.setAsker(null); bridge.setTransport(null); }
    return 'ok';
  }, 60000);

  test('remote: a cancel from the program removes a queued command before the page sees it and stops a running plan before its next step', async (assert) => {
    const srv = fakeBridge();
    bridge.setTransport(srv.transport);
    remote.setAsker({ confirm: async () => true, approve: async () => true, log: () => {} });
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token);
      await remote.setOn(true);
      await waitFor(() => remote.status().connected, 5000, 'connected to the bridge');
      // A plan that would run for a long time: a pause of a second between many rounds.
      const slow = srv.enqueue('run_plan', { name: 'Långsam', steps: JSON.stringify([{ type: 'repeat', id: 'u', params: { until: 'round >= 500', wait_seconds: 1, max_rounds: 500 }, steps: [{ type: 'command', params: { command: 'list_datasets', args: {} } }] }]) });
      await waitFor(() => srv.items.get(slow).state === 'running' && remote.status().running === 'run_plan', 8000, 'the plan running');
      // Meanwhile a queued command is cancelled before the page sees it.
      const queued = srv.enqueue('list_datasets', {});
      assert.equal(srv.cancel(queued), 200);
      assert.equal(srv.items.get(queued).state, 'cancelled');
      assert.equal(srv.cancel(slow), 202, 'the running one is marked');
      const done = await waitFor(() => srv.done(slow), 8000, 'the plan answered after the cancel');
      assert.equal(done.ok, false);
      const [before, after] = t('commands.err.aborted.steps', { n: 1, list: '|' }).split('|');
      assert.ok(done.error.startsWith(before) && done.error.endsWith(after) && done.error.includes('1. ' + t('commands.do.list_datasets')), 'the steps that were done are named: ' + done.error);
      assert.ok(done.cancelled, 'the bridge remembers the cancel');
      assert.equal(srv.cancel(slow), 409, 'what is done cannot be cancelled');
      await wait(300);
      assert.ok(!srv.calls.some((c) => c.path === '/commands/' + queued + '/result'), 'the cancelled queued command never ran');
      assert.equal(remote.status().running, '', 'nothing running');
      assert.equal(remote.status().count, 1, 'one command counted');
      assert.ok(srv.calls.some((c) => c.path === '/commands/' + slow), 'the running command was watched');
    } finally {
      await remote.setOn(false);
      remote.setAsker(null);
      await bridge.disconnect().catch(() => {});
      bridge.setTransport(null);
    }
    return 'ok';
  }, 30000);

  test('remote: Stopp in the app ends a long plan before its next step, the program is told, and the log has how it went', async (assert) => {
    const srv = fakeBridge(); bridge.setTransport(srv.transport); remote.setAsker({ confirm: async () => true, approve: async () => true, log: () => {} });
    const wants = (n) => JSON.stringify([{ type: 'repeat', id: 'u', params: { until: 'round >= 500', wait_seconds: 1, max_rounds: 500 }, steps: [{ type: 'command', params: { command: 'list_datasets', args: {} } }] }].slice(0, n));
    const logged = async () => { const l = D.require('data/ai-log'); return (await l.list()).entries.find((e) => e.command === 'run_plan'); };
    try {
      for (const how of ['person', 'program']) {
        await bridge.connect('http://127.0.0.1:1', srv.token); await remote.setOn(true); await waitFor(() => remote.status().connected, 5000, 'connected');
        const id = srv.enqueue('run_plan', { name: 'Lång ' + how, steps: wants(1) }); await waitFor(async () => { const all = (await D.require('data/ai-log').list()).entries; const plan = all.find((e) => e.command === 'run_plan'); return plan && plan.state === 'running' && all.some((e) => e.parent === plan.id && e.state === 'done'); }, 8000, 'its first step');
        assert.equal((await logged()).state, 'running', 'at work in the log');
        if (how === 'person') D.require('data/ai-log').stop(); else assert.equal(srv.cancel(id), 202);
        const done = await waitFor(() => srv.done(id), 8000, 'the program told'); assert.equal(done.ok, false); assert.equal(done.error.includes(t('remote.stopped.person')), how === 'person', done.error); assert.ok(/1\. ./.test(done.error), 'with what was done: ' + done.error);
        const e = await waitFor(async () => { const x = await logged(); return x.state !== 'running' && x; }, 4000, 'its end in the log'); assert.ok(e.state === 'stopped' && /1\. ./.test(e.error), JSON.stringify(e)); assert.equal(remote.status().on, how !== 'person', 'the way in is closed by the person\'s Stopp only');
      }
    } finally { await remote.setOn(false); remote.setAsker(null); await bridge.disconnect().catch(() => {}); bridge.setTransport(null); }
    return 'ok';
  }, 60000);

  test('remote: the link of the bridge connects an AI chat after a yes, its code is used once and leaves the address, and who connects and asks is said', async (assert) => {
    await D.ensure(['chat']);
    const chat = D.require('ui/settings/chat');
    const srv = fakeBridge(); srv.code = 'engangskod-1234567890-abc';
    const link = 'bryggan?port=8765&kod=' + srv.code;
    assert.deepEqual(chat.parse('file:///C:/app/index.html#/hantera/' + link), { port: 8765, code: 'engangskod-1234567890-abc' });
    for (const bad of ['', 'bryggan?port=0&kod=engangskod-1234567890', 'bryggan?port=99999&kod=engangskod-1234567890', 'bryggan?port=8765@evil.example&kod=engangskod-1234567890', 'bryggan?port=8765&kod=kort']) assert.equal(chat.parse(bad), null, bad);
    const lines = []; const joined = []; const asked = []; let confirms = 0;
    const ctx = { shell: { log: (x) => lines.push(x) } };
    const dialogs = () => Array.from(document.querySelectorAll('dialog.dm-dialog'));
    const press = async (label) => { const b = await waitFor(() => dialogs().flatMap((d) => Array.from(d.querySelectorAll('dm-button, button'))).find((x) => (x.getAttribute('label') || x.textContent || '').trim() === label), 5000, 'the button ' + label); /** @type {any} */ (b).click(); };
    bridge.setTransport(srv.transport);
    remote.setAsker({ confirm: async () => { confirms++; return true; }, approve: async (cmd, args, o) => { asked.push([o.source, o.client]); return false; }, joined: (n) => joined.push(n), log: (x) => lines.push(x) });
    const words = D.require('ui/consent-dialog').words('databases', { host: '127.0.0.1:8765', sends: 'chat' });
    assert.deepEqual([words.lead, words.sends], [t('consent.lead.databases.chat'), t('consent.sends.databases.chat')], 'the internet question speaks of the AI program, not of a database');
    try {
      // A no: nothing has been called, and the code still holds.
      const no = chat.connect(ctx, link);
      await press(t('common.cancel'));
      assert.equal(await no, false); assert.equal(srv.calls.length, 0, 'nothing called before the yes'); assert.equal(remote.status().on, false);
      // A yes: the code is given for the token without any key, the steering is on without a second question, and the text is shown.
      const shown = chat.fromLink(ctx, link);
      await press(t('chat.offer.yes'));
      const text = await waitFor(() => document.querySelector('[data-chat-text]'), 8000, 'the text for the AI program');
      assert.deepEqual(srv.calls[0], { path: '/pair', body: { code: 'engangskod-1234567890-abc' } }); assert.equal(srv.pairedWith, '', 'no key sent with the code');
      assert.equal(confirms, 0, 'asked once, not twice'); assert.equal(remote.status().on, true);
      assert.equal(bridge.connection().url, 'http://127.0.0.1:8765', 'only a bridge on this computer');
      assert.ok(text.textContent.includes('claude mcp add --transport http dataspatium http://127.0.0.1:8765/mcp'), text.textContent);
      assert.ok(!document.querySelector('[data-chat]').textContent.includes('nyckel-for-mcp'), 'the key is not shown');
      assert.ok(chat.textFor('claude', 'u', 'k').includes('"Authorization: Bearer k"') && JSON.parse(chat.textFor('vscode', 'u', 'k')).servers.dataspatium.type === 'http' && JSON.parse(chat.textFor('cursor', 'u', 'k')).mcpServers.dataspatium.headers.Authorization === 'Bearer k');
      // Who connects is said, and stands in the dialog; the approval names it.
      srv.clients = ['Claude Code'];
      await waitFor(() => joined.length, 5000, 'the program is told of');
      assert.deepEqual(joined, ['Claude Code']); assert.ok(lines.includes(t('remote.joined', { name: 'Claude Code' })));
      assert.equal(document.querySelector('[data-chat-clients]').textContent, t('chat.clients', { names: 'Claude Code' }));
      const meta = await table('Kopplingsprov'); srv.client = { name: 'Claude Code', version: '2.1', session: 'a1' };
      const id = srv.enqueue('apply_operation', { dataset: meta.id, operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'n' }) });
      await waitFor(() => srv.done(id), 8000, 'the command answered');
      assert.deepEqual(asked, [['bridge', { name: 'Claude Code', version: '2.1', session: 'a1' }]]);
      const approve = D.require('ui/approve').approve({ name: 'apply_operation' }, { operation: 'rename_column' }, { source: 'bridge', client: { name: '<b>X</b>', version: '' } });
      const box = await waitFor(() => document.querySelector('[data-assistant-approve]'), 5000, 'the approval');
      assert.ok(box.textContent.includes(t('remote.approve.client', { name: '<b>X</b>' })) && !box.querySelector('b'), 'the name a program gives itself is text');
      await press(t('common.cancel')); assert.equal(await approve, false);
      await press(t('common.close')); await shown;
      // The code is in no log, and a second use says how to get a new one.
      assert.ok(!lines.join('\n').includes('engangskod') && !JSON.stringify(D.net && D.net.log ? D.net.log() : []).includes('engangskod'), 'the code is in no log');
      const again = chat.fromLink(ctx, link);
      await press(t('chat.offer.yes'));
      const why = await waitFor(() => document.querySelector('[data-chat-error]'), 5000, 'the reason');
      assert.equal(why.textContent, t('chat.err.used')); assert.equal(remote.status().on, false, 'off after a link that does not hold');
      await press(t('common.close')); await again;
      // The address: the shell takes the code out of it before anything is asked.
      const seen = []; const { Shell } = D.require('ui/shell');
      const was = chat.fromLink; chat.fromLink = async (_c, x) => { seen.push(x); };
      try { await Shell.prototype.openRoute.call({ loadMode: async () => ({}), store: { get: () => ({ datasets: [] }), set() {} }, setAddress: (x) => seen.push(x), ctx }, { mode: 'hantera', object: link }); } finally { chat.fromLink = was; }
      assert.deepEqual(seen, ['#/hantera', link]);
    } finally {
      await remote.setOn(false);
      remote.setAsker(null);
      for (const d of dialogs()) d.remove();
      await bridge.disconnect().catch(() => {});
      bridge.setTransport(null);
    }
    return 'ok';
  }, 60000);

  test('remote: a bridge started without --allow-commands is told, and the switch shows the state in Internetåtkomst', async (assert) => {
    const srv = fakeBridge({ commands: false });
    bridge.setTransport(srv.transport);
    remote.setAsker({ confirm: async () => true, approve: async () => false, log: () => {} });
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token);
      await remote.setOn(true);
      await waitFor(() => remote.status().reason === 'flag', 5000, 'the flag told');
      assert.equal(remote.status().connected, false);
      const card = await D.require('ui/settings/network').networkCard({ ui: { icon: () => document.createElement('span'), toast: { show() {} }, button: D.require('ui/basic').button }, shell: { log() {} } }, () => {});
      assert.equal(card.querySelector('[data-remote-state]').getAttribute('data-remote-state'), 'flag', 'the state shown');
      assert.equal(card.querySelector('[data-remote-state]').textContent, t('remote.state.flag'));
      assert.ok(/** @type {any} */ (card.querySelector('[data-remote]')).checked, 'the switch on');
      await remote.setOn(false);
      const off = await D.require('ui/settings/network').networkCard({ ui: { icon: () => document.createElement('span'), toast: { show() {} }, button: D.require('ui/basic').button }, shell: { log() {} } }, () => {});
      assert.equal(off.querySelector('[data-remote-state]').getAttribute('data-remote-state'), 'off');
    } finally {
      await remote.setOn(false);
      remote.setAsker(null);
      await bridge.disconnect().catch(() => {});
      bridge.setTransport(null);
    }
    return 'ok';
  });

  test('remote: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the AI in the app with the app's commands (ai/assistant, F30 a, F32 a, F34 a) against a mocked Anthropic Messages
 * server (a virtual dataspatium-asset:// address, no network) that answers by call count: it reads, asks for a writing command
 * that the person approves or refuses, asks the person a question, proposes a plan and answers in words; the conversation is
 * remembered between sessions as a notebook (F37 b). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const assistant = D.require('ai/assistant');
  const providers = D.require('ai/providers');
  const datasets = D.require('data/datasets');
  const BASE = 'dataspatium-asset://tests/ai-assistant';
  const json = (data) => ({ kind: 'text', data: JSON.stringify(data), status: 200 });
  const created = [];
  const world = { calls: 0, script: [], bodies: [] };
  const toolUse = (name, input) => ({ id: 'm' + world.calls, content: [{ type: 'tool_use', id: 'tu' + world.calls, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 100, output_tokens: 20 } });
  const words = (text) => ({ id: 'm' + world.calls, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 } });
  // The virtual server sees only the address; the bodies are read where the app sends them (api/http).
  const http = D.require('api/http');
  let realRequest = null;
  D.net.virtual('tests/ai-assistant/', async (url) => {
    if (!url.endsWith('/v1/messages')) return { kind: 'text', data: '{}', status: 404 };
    const next = world.script[world.calls] || words('Klart.');
    world.calls++;
    return json(typeof next === 'function' ? next() : next);
  });
  let provider = null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }

  test('assistant: reads, runs an approved command, asks the person, proposes a plan and answers; the language is in the system text', async (assert) => {
    realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE) && req.body) world.bodies.push(String(req.body)); return realRequest(req); };
    provider = await providers.save({ id: 'ai-test-assistant', kind: 'anthropic', name: 'Mock assistant', baseUrl: BASE + '/', model: 'claude-test' });
    providers.setKey(provider.id, 'sk-test-assistant');
    await providers.setPolicy('ask');
    const meta = await datasets.create({ name: 'Assistentprov', columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 3]] });
    created.push(meta.id);
    world.calls = 0; world.bodies = [];
    world.script = [
      () => toolUse('describe_dataset', { dataset: meta.id }),
      () => toolUse('apply_operation', { dataset: meta.id, operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'invånare' }) }),
      () => toolUse('ask_person', { question: 'Vill du ha ett diagram?', options: [{ label: 'Ja', description: 'Ett stapeldiagram' }, { label: 'Nej', description: null }], allow_free: null }),
      () => toolUse('propose_plan', { name: 'Varje månad', steps: JSON.stringify([{ type: 'command', id: 'ut', params: { command: 'export_dataset', args: { dataset: meta.id, format: 'csv' } } }]) }),
      () => words('Jag döpte om kolumnen antal till invånare.'),
    ];
    const approvals = []; const questions = []; const events = [];
    const r = await assistant.run({
      provider, task: 'Döp om antal till invånare',
      approve: async (cmd, args) => { approvals.push([cmd.name, args.operation]); return true; },
      ask: async (q) => { questions.push(q); return { answer: 'Ja', index: 0, free: false }; },
      onEvent: (ev) => events.push(ev.type),
    });
    assert.equal(r.stopped, 'answered');
    assert.equal(r.answer, 'Jag döpte om kolumnen antal till invånare.');
    assert.deepEqual(approvals, [['apply_operation', 'rename_column']], 'only the writing command was approved');
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['kommun', 'invånare'], 'applied after approval');
    assert.equal(questions[0].question, 'Vill du ha ett diagram?');
    assert.deepEqual(questions[0].options.map((o) => o.label), ['Ja', 'Nej']);
    assert.ok(r.plan && r.plan.name === 'Varje månad' && r.plan.steps[0].params.command === 'export_dataset', 'the plan as a draft flow');
    assert.ok(events.includes('plan') && events.includes('step'), 'events for the panel');
    assert.deepEqual(r.steps.map((s) => s.command + ':' + s.ok + ':' + s.writes), ['describe_dataset:true:false', 'apply_operation:true:true', 'ask_person:true:false', 'propose_plan:true:false']);
    const flow = assistant.toFlow(r.steps, 'Från AI');
    assert.deepEqual(flow.steps.map((s) => s.params.command), ['apply_operation'], 'the writing steps that ran become a flow');
    const first = JSON.parse(world.bodies[0]);
    assert.ok(first.system.includes(`(${D.require('ui/i18n').language()})`), 'the language in the system text');
    assert.ok(first.tools.some((x) => x.name === 'ask_person') && first.tools.some((x) => x.name === 'run_sql'), 'commands and ask_person as tools');
    const second = JSON.parse(world.bodies[1]);
    assert.ok(JSON.stringify(second.messages).includes('[data from the app]'), 'answers marked as data');
    return 'ok';
  });

  test('assistant: a picture the person hands out goes to the AI beside the words, and none to a model that reads text only', async (assert) => {
    await D.ensure(['flows', 'plan', 'raster']); const ring = [[15, 60], [15.002, 60], [15.002, 60.001], [15, 60.001], [15, 60]];
    const meta = await datasets.create({ name: 'Assistentens karta', columns: [{ name: 'geometri', type: 'text' }], rows: [[JSON.stringify({ type: 'Polygon', coordinates: [ring] })]] }); created.push(meta.id);
    const draw = () => toolUse('render_map', { dataset: meta.id, bounds: null, background: null }); const said = []; let answer = true;
    const run = async (p, more = {}) => { world.calls = 0; world.bodies = []; world.script = [draw, () => words('En ruta.')]; return assistant.run(Object.assign({ provider: p, task: 'Titta på kartan', approve: async () => { throw new Error('no writing command'); }, picture: async (what) => { said.push(what); return answer; } }, more)); };
    const got = () => JSON.parse(world.bodies[1]).messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((x) => x.type === 'tool_result');
    const r = await run(provider); assert.ok(r.steps[0].ok, r.steps[0].error); assert.ok(said.length === 1 && said[0].to.includes('Mock assistant') && said[0].to.includes('claude-test'), 'the person sees which service and model');
    const block = got().content; const image = block.find((x) => x.type === 'image'); const text = block.find((x) => x.type === 'text').text;
    assert.ok(image && image.source.media_type === 'image/png' && image.source.data === said[0].image.base64, 'the picture as a picture'); assert.ok(!text.includes(image.source.data.slice(0, 100)) && text.includes('attached'), 'and not in the words');
    await run(provider); assert.equal(said.length, 1, 'one yes for the dataset'); assert.ok(got().content.some((x) => x.type === 'image'));
    const other = Object.assign({}, provider, { model: 'claude-other' }); answer = false; const no = await run(other); assert.equal(said.length, 2, 'another model is asked about'); assert.ok(no.steps[0].refused && !world.bodies[1].includes('"image"'), 'a no hands nothing out');
    const sees = providers.seesImages; providers.seesImages = () => false; let blind; try { blind = await run(other); } finally { providers.seesImages = sees; } assert.ok(blind.steps[0].ok, blind.steps[0].error); assert.ok(said.length === 2 && !/base64|"image"/.test(JSON.stringify(got())), 'text only: nobody is asked and nothing is sent');
    return 'ok';
  });

  test('assistant: a refused command is not run and the refusal goes back to the AI; a closed question is an answer too', async (assert) => {
    const meta = await datasets.create({ name: 'Assistentprov nej', columns: [{ name: 'a', type: 'text' }], rows: [['x']] });
    created.push(meta.id);
    world.calls = 0; world.bodies = [];
    world.script = [
      () => toolUse('apply_operation', { dataset: meta.id, operation: 'delete_rows', params: JSON.stringify({ where: '1 = 1' }) }),
      () => toolUse('ask_person', { question: 'Vad vill du göra?', options: [{ label: 'A', description: null }, { label: 'B', description: null }], allow_free: true }),
      () => toolUse('propose_plan', { name: 'Fel', steps: '[{"type": "format_disk"}]' }),
      () => words('Jag gör inget.'),
    ];
    const r = await assistant.run({ provider, task: 'Töm tabellen', approve: async () => false, ask: async () => null });
    assert.equal(await datasets.count(meta.id), 1, 'nothing deleted');
    assert.equal(r.steps[0].refused, true);
    assert.ok(JSON.stringify(JSON.parse(world.bodies[1]).messages).includes('refused'), 'the AI learns it was refused');
    assert.equal(r.steps[1].ok, false, 'a closed question');
    assert.equal(r.steps[2].ok, false, 'a plan with an unknown step is refused');
    assert.equal(r.plan, null);
    assert.deepEqual(assistant.toFlow(r.steps, 'x').steps, [], 'nothing ran that could become a flow');
    return 'ok';
  });

  test('assistant: the budget of turns ends the loop, and cancelling stops it', async (assert) => {
    world.calls = 0;
    world.script = Array.from({ length: 10 }, () => () => toolUse('list_datasets', {}));
    const r = await assistant.run({ provider, task: 'Lista', approve: async () => false, budget: { turns: 3 } });
    assert.equal(r.stopped, 'budget');
    assert.equal(r.steps.length, 3);
    const ctl = new AbortController(); ctl.abort();
    const c = await assistant.run({ provider, task: 'Lista', approve: async () => false, signal: ctl.signal });
    assert.equal(c.stopped, 'cancelled');
    return 'ok';
  });

  test('assistant: the floating panel sends a task, shows the approval dialog and the question, and saves the steps as a flow', async (assert) => {
    const flows = D.require('data/flows');
    const meta = await datasets.create({ name: 'Assistentprov panel', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'integer' }], rows: [['x', 1]] });
    created.push(meta.id);
    world.calls = 0;
    world.script = [
      () => toolUse('apply_operation', { dataset: meta.id, operation: 'rename_column', params: JSON.stringify({ column: 'b', name: 'c' }) }),
      () => toolUse('ask_person', { question: '<b>Klar?</b>', options: [{ label: 'Ja', description: null }, { label: 'Nej', description: null }], allow_free: null }),
      () => words('Kolumnen heter nu c.'),
    ];
    const ctx = { shell: { log() {}, openFlows() {} } };
    const ui = D.require('ui/assistant');
    const handle = ui.open(ctx);
    try {
      await waitFor(() => handle.state.providers.length, 3000, 'the providers');
      handle.state.providerId = provider.id;
      handle.state.task = 'Byt namn på b';
      const sent = handle.send();
      const approval = await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="apply_operation"]'), 5000, 'the approval dialog');
      assert.ok(/rename_column/.test(approval.textContent), 'the real arguments are shown: ' + approval.textContent);
      const dlg = approval.closest('dialog');
      /** @type {HTMLElement} */ (dlg.querySelectorAll('.dm-dialog-actions dm-button[variant="primary"] button')[0]).click();
      const q = await waitFor(() => handle.panel.el.querySelector('[data-ask]'), 5000, 'the question in the panel');
      assert.equal(q.querySelector('b'), null, 'the question is text only');
      /** @type {HTMLElement} */ (q.querySelector('[data-ask-option="0"] button')).click();
      await sent;
      assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['a', 'c'], 'renamed after approval');
      assert.ok(handle.panel.el.textContent.includes('Kolumnen heter nu c.'), 'the answer in the panel');
      const before = (await flows.list()).length;
      const save = Array.from(handle.panel.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === D.t('assistant.steps.save'));
      assert.ok(save, 'the steps can be saved as a flow');
      /** @type {HTMLElement} */ (save.querySelector('button')).click();
      await waitFor(async () => (await flows.list()).length === before + 1, 3000, 'the saved flow');
      const made = (await flows.list()).find((f) => f.steps.length === 1 && f.steps[0].params.command === 'apply_operation' && f.steps[0].params.args.dataset === meta.id);
      assert.ok(made, 'one command step');
      await flows.remove(made.id);
      assert.equal(ui.open(ctx), handle, 'one panel per page');
      // A task that failed stands in the box again, to send once more.
      world.calls = 0; world.script = [() => { throw new Error('nere'); }];
      handle.state.task = 'Räkna raderna';
      await handle.send();
      const last = handle.state.exchanges[handle.state.exchanges.length - 1];
      assert.ok(last.error, 'the run failed'); assert.equal(handle.state.task, 'Räkna raderna');
    } finally { handle.panel.close(); }
    return 'ok';
  }, 30000);

  test('assistant: the conversation is remembered between sessions as a notebook of the workspace, goes into no bundle, reaches the provider as history, and Nytt samtal forgets it', async (assert) => {
    const notebooks = D.require('analysis/notebooks');
    const workspace = D.require('data/workspace');
    await assistant.forget();
    assert.deepEqual(await assistant.recall(), [], 'nothing remembered at the start');
    await assistant.remember({ task: 'Hur många rader har Assistentprov?', answer: 'Två rader.' });
    await assistant.remember({ task: 'Och  kolumner?', answer: 'Två kolumner: kommun och invånare.\n' });
    const got = await assistant.recall();
    assert.deepEqual(got.map((x) => x.task + ' / ' + x.answer), ['Hur många rader har Assistentprov? / Två rader.', 'Och kolumner? / Två kolumner: kommun och invånare.']);
    assert.ok(got.every((x) => /^\d{4}-\d\d-\d\dT/.test(x.at)), 'each with its time');
    const history = assistant.historyOf(got);
    assert.deepEqual(history.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
    assert.equal(history[3].content[0].text, 'Två kolumner: kommun och invånare.');
    const nb = (await notebooks.list()).find((x) => x.kind === assistant.MEMORY_KIND);
    assert.ok(nb && nb.name === D.t('assistant.title') && nb.cells.length === 2 && nb.cells[0].type === 'markdown' && /Hur många rader/.test(nb.cells[0].source), 'a notebook the person can read');
    const meta = await datasets.create({ name: 'Assistentprov minne', columns: [{ name: 'a', type: 'text' }], rows: [['x']] });
    created.push(meta.id);
    const bundle = await workspace.collect({ kind: 'bundle', datasetIds: [meta.id], listAll: false });
    assert.ok(!Object.keys(bundle.files).includes('notebooks/' + nb.id + '.nb.json'), 'not in a bundle for others');
    const backup = await workspace.collect({});
    assert.ok(Object.keys(backup.files).includes('notebooks/' + nb.id + '.nb.json'), 'in the person\'s own backup');
    // The panel shows the memory, sends it to the provider as earlier turns, remembers the new exchange, and forgets on Nytt samtal.
    world.calls = 0; world.bodies = [];
    world.script = [() => words('Tre rader nu.')];
    const ctx = { shell: { log() {}, openFlows() {} } };
    const ui = D.require('ui/assistant');
    const handle = ui.open(ctx);
    try {
      // The panel sets its state before it reads the last provider and renders, so wait for the line itself.
      await waitFor(() => handle.state.providers.length && handle.panel.el.querySelector('[data-assistant-memory]'), 3000, 'the providers and the memory');
      assert.equal(handle.panel.el.querySelector('[data-assistant-memory]').getAttribute('data-assistant-memory'), '2', 'the memory shown');
      handle.state.providerId = provider.id;
      handle.state.task = 'Och nu?';
      await handle.send();
      const sent = JSON.parse(world.bodies[0]);
      assert.equal(sent.messages[0].content, 'Hur många rader har Assistentprov?', 'the earlier task first');
      assert.equal(sent.messages[4].content, 'Och nu?', 'then the new one');
      await waitFor(async () => (await assistant.recall()).length === 3, 3000, 'the new exchange remembered');
      const fresh = Array.from(handle.panel.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === D.t('assistant.new'));
      assert.ok(fresh, 'Nytt samtal offered');
      /** @type {HTMLElement} */ (fresh.querySelector('button')).click();
      await waitFor(async () => (await assistant.recall()).length === 0, 3000, 'forgotten');
      assert.equal(handle.panel.el.querySelector('[data-assistant-memory]'), null, 'the memory line gone');
    } finally { handle.panel.close(); }
    return 'ok';
  }, 30000);

  test('assistant: two presses on Send ask once, and after the services\' dialog this conversation is not told the AI a second time', async (assert) => {
    await assistant.forget(); const ctx = { store: D.shell ? D.shell.store : null, shell: D.shell || { log() {} } }; const handle = D.require('ui/assistant').open(ctx); const ways = D.require('ui/bearbeta/ai-providers'); const manage = ways.manage;
    try {
      await waitFor(() => handle.state.providers.length, 5000, 'the services'); handle.state.providerId = provider.id;
      world.calls = 0; world.bodies = []; world.script = [() => words('Ett svar.'), () => words('Svar två.'), () => words('Svar tre.')];
      handle.state.task = 'Fråga ett'; await Promise.all([handle.send(), handle.send()]); assert.equal(handle.state.exchanges.length, 1, 'one question, one run'); assert.equal(world.calls, 1);
      await waitFor(async () => (await assistant.recall()).length === 1, 5000, 'the memory'); ways.manage = async () => {};
      const open = Array.from(handle.panel.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === D.t('ai.providers.manage')); (open.querySelector('button') || open).click(); await wait(500);
      assert.ok(!handle.panel.el.querySelector('[data-assistant-memory]'), 'the conversation in sight is called an earlier one');
      world.calls = 0; world.bodies = []; world.script = [() => words('Svar två.')]; handle.state.task = 'Fråga två'; await handle.send();
      assert.equal(world.bodies[0].split('Fråga ett').length - 1, 1, 'the first question goes along once');
    } finally { ways.manage = manage; handle.panel.close(); await assistant.forget(); }
    return 'ok';
  });

  test('assistant: without an AI there are two ways to add one and no field, here and in Fråga AI, each with its form filled in; what is written stays (C1)', async (assert) => {
    const t = D.t; const real = providers.list; const ctx = { store: D.shell ? D.shell.store : null, shell: D.shell || { log() {} } }; providers.list = async () => []; let model = null; const panels = /** @type {any[]} */ ([]); const handle = D.require('ui/assistant').open(ctx);
    const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click(); const top = () => document.querySelector('dialog[open]'); const field = (/** @type {string} */ key) => /** @type {any} */ (top().querySelector(`[label="${t(key)}"]`)).value;
    /** Each way opens the form with what is right for it, and the panel stands after Avbryt. @param {any} root */
    const ways = async (root) => { for (const [id, preset, kind, host] of [['here', 'ollama', 'openai', '127.0.0.1'], ['net', 'anthropic', 'anthropic', 'anthropic.com']]) {
      press(root.querySelector(`[data-ai-choose="${id}"]`)); await waitFor(() => top() && top().querySelector('[data-ai-form-model]'), 5000, 'the form'); assert.deepEqual([field('ai.preset'), field('ai.kind'), field('ai.baseUrl').includes(host), !!field('ai.name')], [preset, kind, true, true], id);
      press(Array.from(top().querySelectorAll('.dm-dialog-actions dm-button')).find((b) => b.textContent.trim() === t('common.cancel'))); await waitFor(() => !top() && root.querySelector('[data-ai-none]'), 5000, 'the panel again'); } };
    try {
      const el = handle.panel.el; await waitFor(() => el.querySelector('[data-ai-none]'), 5000, 'the choice: ' + el.textContent); assert.ok(el.textContent.includes(t('ai.choose')) && !el.querySelector('dm-input') && !el.querySelector('.dm-floating-actions dm-button'), el.textContent); await ways(el);
      handle.state.task = 'Räkna dörrarna'; handle.render(); assert.ok(el.querySelector('dm-input').value === 'Räkna dörrarna' && el.querySelector('[data-ai-none]'), 'a task that is written stays');
      model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile(), { format: 'model' }, null, 'Utan AI');
      const make = async (/** @type {any} */ o) => { const p = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, Object.assign({ datasetId: model.id }, o)); panels.push(p); document.body.appendChild(p.el); await waitFor(() => p.el.querySelector('[data-ai-none]'), 5000, 'the choice in Fråga AI'); return p.el; };
      const ask = await make({}); assert.ok(!ask.querySelector('[data-ai-question]') && !ask.querySelector('[data-ai-ask]'), ask.textContent); await ways(ask);
      assert.equal(/** @type {any} */ ((await make({ mode: 'build', brief: 'Ett hus' })).querySelector('[data-ai-question]')).value, 'Ett hus', 'a brief stays');
    } finally { providers.list = real; handle.panel.close(); for (const p of panels) { p.destroy(); p.el.remove(); } if (model) await datasets.remove(model.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('assistant: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    if (provider) await providers.remove(provider.id).catch(() => {});
    if (realRequest) http.request = realRequest;
    assert.ok(true);
  });
})();

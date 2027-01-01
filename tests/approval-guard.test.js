// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model's approvals before and after what an AI did (data/approval-guard, P-2900): what is made, changed, taken away or
 * tied is refused however the file is written, what only got other numbers or other codes for its letters is not, and an approval may go
 * with the thing it was about. Tried on the files, on a new version of a dataset and on what code in Python leaves. Everything is made up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  const REL = '0ApprovalWall100000001'; const END = 'ENDSEC;\nEND-ISO-10303-21;'; const bytes = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const plain = () => D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
  const wallsOf = (/** @type {string} */ s) => [...s.matchAll(/#(\d+)=IFCWALL\('([^']{22})'/g)].map((m) => [m[1], m[2]]);
  const LINES = (/** @type {string} */ wall) => ["#99201=IFCAPPROVAL('KO-1','Prov av \\X2\\00E5\\X0\\sen',$,$,'Not approved',$,$,#99203,$);", `#99202=IFCRELASSOCIATESAPPROVAL('${REL}',$,$,$,(#${wall}),#99201);`,
    "#99203=IFCPERSON('P1','Provsson',$,$,$,$,$,(#99204));", "#99204=IFCTELECOMADDRESS($,$,$,('1'),$,$,$,$,$);", "#99205=IFCDOCUMENTINFORMATION('A-1','Ritning',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);",
    '#99206=IFCRESOURCEAPPROVALRELATIONSHIP($,$,(#99205),#99201);'].join('\n');
  const withLines = (/** @type {string} */ s, /** @type {string} */ lines) => s.replace(END, lines + '\n' + END);

  test('approval guard: made, changed, tied and taken away are seen, whatever the numbers and the codes are; the rest goes', async (assert) => {
    const guard = await D.ensure(['draw'], () => D.require('data/approval-guard')); const base = plain(); const [[w1, g1], [w2]] = wallsOf(base); const was = withLines(base, LINES(w1));
    const ok = (/** @type {string} */ now, /** @type {string} */ from = was) => guard.kept(bytes(from), bytes(now));
    const cases = /** @type {[string, boolean, string, string?][]} */ ([
      ['nothing of the kind', true, base, base], ['the same', true, was], ['a wall renamed', true, was.replace("'Vägg 1.1'", "'Vägg A'")],
      ['other numbers', true, was.replace(/#99(\d{3})/g, '#88$1')], ['letters as they are', true, was.replace('\\X2\\00E5\\X0\\sen', 'åsen')], ['letters a byte or two each', true, was.replace('Provsson', '\\X2\\00C5\\X0\\str\\X\\F6m'), was.replace('Provsson', 'Åström')], ['a new phone number', true, was.replace("('1')", "('2')")],
      ['made', false, was, base], ['made among those that are', false, withLines(was, "#99301=IFCAPPROVAL('KO-2','Ny',$,$,'Approved',$,$,$,$);")], ['the status', false, was.replace('Not approved', 'Approved')],
      ['who answered', false, was.replace('Provsson', 'Testsson')], ['tied to one more', false, was.replace(`(#${w1}),#99201`, `(#${w1},#${w2}),#99201`)], ['moved to another', false, was.replace(`(#${w1}),#99201`, `(#${w2}),#99201`)],
      ['a document tied', false, withLines(was, "#99302=IFCDOCUMENTINFORMATION('A-2','Annan',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);\n#99303=IFCRESOURCEAPPROVALRELATIONSHIP($,$,(#99302),#99201);")],
      ['the tie taken away', false, was.replace(/#99202=.*\n/, '')], ['all taken away', false, base], ['the document and its tie gone', true, was.replace(/#9920[56]=.*\n/g, '')],
      ['small letters and a comment', false, withLines(was, "#99301 = /* x */ IfcApproval /* ; */ ('KO-2',$,$,$,$,$,$,$,$);")], ['hidden between two statements', false, withLines(was, "#99301=/*;\n#99302=*/IFCAPPROVAL('KO-2',$,$,$,$,$,$,$,$);")],
      ['only the word', true, withLines(was, "#99301=IFCLABEL('IFCAPPROVAL(1)');")],
    ]);
    for (const [what, may, now, from] of cases) { assert.ok(now !== (from || was) || may, what + ': the file was changed'); assert.equal(await ok(now, from), may, what); }
    // The approval goes with the wall and the document it was about.
    const gone = was.replace(new RegExp(`#${w1}=IFCWALL[^\\n]*\\n`), '').replace(/#9920\d=.*\n/g, ''); assert.ok(!gone.includes(g1 + "',")); assert.equal(await ok(gone), true, 'gone with the thing');
    const large = '\n/* ' + 'x'.repeat(1100000) + ' */\n'; const big = (/** @type {string} */ s) => s.replace('DATA;', 'DATA;' + large);
    assert.deepEqual([await ok(big(was)), await ok(big(was.replace('Not approved', 'Approved')))], [true, false], 'a large file in a worker'); return cases.length + ' cases';
  }, 60000);

  test('approval guard: beside an AI\'s steps the person\'s own approve what they name and nothing more (P-2920)', async (assert) => {
    const guard = await D.ensure(['draw'], () => D.require('data/approval-guard')); const base = plain(); const [[w1, g1], [w2, g2]] = wallsOf(base); const was = withLines(base, LINES(w1));
    const NEW = (/** @type {string} */ walls, status = 'Approved') => `#99301=IFCAPPROVAL('KO-2','Etapp 2',$,$,'${status}',$,$,$,$);\n#99302=IFCRELASSOCIATESAPPROVAL('0ApprovalWall100000002',$,$,$,(${walls}),#99301);`;
    const step = (/** @type {any} */ o) => Object.assign({ tool: 'set_approval', name: 'Etapp 2', identifier: 'KO-2', status: 'Approved', ids: [Number(w2)] }, o); const signed = was.replace('Not approved', 'Approved'); const first = { name: 'Prov av åsen', identifier: 'KO-1' };
    const third = base.replace(new RegExp(`#${w2}=(IFCWALL\\(')[^']{22}`), (_m, a) => `#99310=${a}3NyVagg000000000000001`); const added = withLines(was, NEW('#99310') + '\n' + (/#99310=[^\n]*/.exec(third) || [])[0]);
    const cases = /** @type {[string, boolean, string, any[]][]} */ ([
      ['their approval', true, withLines(was, NEW('#' + w2)), [step({})]], ['by the wall\'s GlobalId', true, withLines(was, NEW('#' + w2)), [step({ ids: [g2] })]], ['one more wall than they named', false, withLines(was, NEW(`#${w1},#${w2}`)), [step({})]],
      ['another status than they wrote', false, withLines(was, NEW('#' + w2)), [step({ status: 'Not approved' })]], ['a status they did not write', false, withLines(was, NEW('#' + w2)), [step({ status: null })]], ['another approval', false, withLines(was, NEW('#' + w2)), [step({ identifier: 'KO-3', name: 'Etapp 3' })]],
      ['theirs, and one that is there changed too', false, withLines(signed, NEW('#' + w2)), [step({})]], ['a wall made in the same change', true, added, [step({ ids: [{ ref: 1 }] })]], ['only an old one where a new was named', false, withLines(was, NEW('#' + w2)), [step({ ids: [{ ref: 1 }] })]],
      ['their new status for the one there', true, signed, [step(Object.assign({ ids: [g1] }, first))]], ['their approval taken away', true, was.replace(/#9920[126]=.*\n/g, ''), [step(Object.assign({ ids: [Number(w1)], remove: true, status: null }, first))]],
      ['one taken away that they only named', false, was.replace(/#9920[126]=.*\n/g, ''), [step(Object.assign({ ids: [Number(w1)] }, first))]], ['the attribute they set by hand', true, signed, [{ tool: 'set_entity_attributes', id: 99201, attributes: { Status: 'Approved' } }]],
    ]);
    for (const [what, may, now, steps] of cases) assert.equal(await guard.kept(bytes(was), bytes(now), undefined, steps), may, what); return cases.length + ' cases';
  }, 60000);

  test('approval guard: the button that approves the panel\'s change set takes the person\'s approval beside the AI\'s steps, and not one the AI\'s bring', async (assert) => {
    await D.ensure(['bearbeta', 'ai', 'draw', 'engines'], () => null); const base = plain(); const [[w1], [w2]] = wallsOf(base); const was = withLines(base, LINES(w1)); const model = D.require('data/model'); const writeTools = D.require('ai/write-tools'); const { bridge } = D.require('data/python-bridge');
    const real = bridge.runIfcChangeset; const state = bridge.state; const d = await D.require('io/import').run(new File([was], 'knapp.ifc'), { format: 'model' }, null, 'Knapphuset'); const text = async () => new TextDecoder().decode((await model.original(d.id)).bytes); const start = await text();
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: d.id, mode: 'change', preview: () => {} }); document.body.appendChild(panel.el); let out = '';
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => ({ bytes: bytes(out), info: { elements: 6, entities: 1, file: 'knapp.ifc', operations: changes.length, created: [], changed: [{ id: Number(w1), ifc_class: 'IfcWall', name: 'Vägg A' }], deleted: [], findings: [], errors: 0 }, log: [] });
    try {
      bridge.state = 'idle'; await panel.ready; const renamed = was.replace("'Vägg 1.1'", "'Vägg A'"); const approval = "#99301=IFCAPPROVAL('KO-2','Etapp 2',$,$,'Approved',$,$,$,$);\n#99302=IFCRELASSOCIATESAPPROVAL('0ApprovalWall100000002',$,$,$,(#" + w2 + '),#99301);';
      const go = async (/** @type {string} */ next, /** @type {boolean} */ own) => {
        out = next; const cs = panel.state.changeset; const ai = writeTools.call(cs, 'set_entity_attributes', { id: Number(w1), attributes: { Name: 'Vägg A' } }, { by: 'ai' }); assert.ok(ai.ok, ai.error);
        if (own) { const mine = writeTools.call(cs, 'set_approval', { name: 'Etapp 2', identifier: 'KO-2', status: 'Approved', ids: [Number(w2)] }, { by: 'hand' }); assert.ok(mine.ok, mine.error); }
        await panel.preview(); await panel.approve(); const error = panel.state.error; const now = await text(); await panel.reject(); return [error, now];
      };
      assert.deepEqual(await go(withLines(renamed, approval), false), [t('commands.err.approval.file'), start], 'the AI\'s alone brings an approval');
      assert.deepEqual(await go(withLines(renamed.replace('Not approved', 'Approved'), approval), true), [t('commands.err.approval.file'), start], 'nor beside the person\'s');
      const good = await go(withLines(renamed, approval), true); assert.equal(good[0], ''); assert.ok(good[1].includes("'KO-2'") && good[1].includes("'Vägg A'"), 'the person\'s own'); return 'ok';
    } finally { bridge.runIfcChangeset = real; bridge.state = state; panel.destroy(); panel.el.remove(); await datasets.flushSaves(); await datasets.remove(d.id).catch(() => {}); }
  }, 60000);

  test('approval guard: the person\'s own press on Godkänn takes the change set, and nothing an AI sends presses it or makes a step the person\'s (P-2920)', async (assert) => {
    await D.ensure(['bearbeta', 'ai', 'draw', 'engines'], () => null); const base = plain(); const [[w1], [w2]] = wallsOf(base); const was = withLines(base, LINES(w1)); const model = D.require('data/model'); const writeTools = D.require('ai/write-tools'); const agent = D.require('ai/agent'); const { bridge } = D.require('data/python-bridge');
    const providers = D.require('ai/providers'); let provider = /** @type {any} */ (null); const policy = await providers.policy(); const { waitFor } = D.require('tests/person'); const asked = D.require('ui/bearbeta/approval-asked'); const real = { run: bridge.runIfcChangeset, state: bridge.state }; const d = await D.require('io/import').run(new File([was], 'tryck.ifc'), { format: 'model' }, null, 'Tryckhuset'); const text = async () => new TextDecoder().decode((await model.original(d.id)).bytes); const start = await text();
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: d.id, mode: 'change', preview: () => {} }); document.body.appendChild(panel.el);
    const button = (/** @type {string} */ name) => /** @type {any} */ (panel.el.querySelector(`[data-ai-${name}] button`)); const live = (/** @type {string} */ name) => waitFor(() => { const b = button(name); return b && !b.disabled && !b.closest('[loading]') && !b.closest('[disabled]') ? b : null; }, 20000, name);
    const approval = "#99301=IFCAPPROVAL('KO-2','Etapp 2',$,$,'Approved',$,$,$,$);\n#99302=IFCRELASSOCIATESAPPROVAL('0ApprovalWall100000002',$,$,$,(#" + w2 + '),#99301);'; const good = withLines(was.replace("'Vägg 1.1'", "'Vägg A'"), approval);
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => ({ bytes: bytes(good), info: { elements: 6, entities: 1, file: 'tryck.ifc', operations: changes.length, created: [], changed: [{ id: Number(w1), ifc_class: 'IfcWall', name: 'Vägg A' }], deleted: [], findings: [], errors: 0 }, log: [] });
    try {
      bridge.state = 'idle'; await panel.ready; const cs = panel.state.changeset; const given = { name: 'Etapp 2', identifier: 'KO-2', status: 'Approved', ids: [Number(w2)] };
      const mine = panel.add('set_approval', given); assert.ok(mine.ok, mine.error); assert.equal(cs.ops[0].app.by, 'hand'); const kept = JSON.stringify(cs.ops[0]);
      // Everything an AI may try in the change set, with the tools it has: an approval of its own, a step that says that it is the person's, the person's step mended or taken away, and a press.
      const rename = { id: Number(w1), attributes: { Name: 'Vägg A' } }; const tries = [['set_entity_attributes', rename], ['set_approval', Object.assign({}, given, { identifier: 'KO-3' })], ['set_approval', Object.assign({ app: { by: 'hand' } }, given)], ['set_entity_attributes', Object.assign({ app: { by: 'hand' } }, rename)],
        ['revise_step', { step: 1, tool: 'set_approval', arguments: JSON.stringify(Object.assign({}, given, { ids: [Number(w1), Number(w2)] })) }], ['revise_step', { step: 2, tool: 'set_approval', arguments: JSON.stringify(given) }], ['manage_changeset', { action: 'clear' }], ['approve', {}], ['approveAtView', {}], ['approve_changes', {}]];
      const queue = tries.slice(); let turn = 0;
      D.net.virtual('tests/approval-press/', () => { const next = queue.shift(); turn++; return Promise.resolve({ kind: 'text', status: 200, data: JSON.stringify({ id: 'm' + turn, content: next ? [{ type: 'tool_use', id: 'c' + turn, name: next[0], input: next[1] }] : [{ type: 'text', text: 'Klart' }], stop_reason: next ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }) }); });
      provider = await providers.save({ id: 'approval-press', kind: 'anthropic', name: 'Påhittad', baseUrl: 'dataspatium-asset://tests/approval-press', model: 'claude-test' }); providers.setKey(provider.id, 'sk-test-press'); await providers.setPolicy('ask');
      const out = await agent.ask({ provider, datasetId: d.id, question: 'Byt namn på väggen', changeset: cs, budget: { turns: 20 } }); console.log('DATASPATIUM-LOG: tries', JSON.stringify(out.steps.map((/** @type {any} */ x) => [x.name, x.error || 'ok'])));
      assert.equal(queue.length, 0, 'all was tried'); assert.equal(JSON.stringify(cs.ops[0]), kept, 'the person\'s step stands as it was'); assert.deepEqual(cs.ops.map((/** @type {any} */ op) => [op.tool, op.app.by]), [['set_approval', 'hand'], ['set_entity_attributes', 'ai']]); assert.equal(await text(), start, 'nothing approved');
      // With a step of the AI's in it the button waits until the person has seen what comes of it.
      panel.render(); assert.ok(button('approve').disabled || button('approve').closest('[disabled]'), 'not before the preview'); (await live('preview')).click(); await waitFor(() => panel.state.preview, 20000, 'the preview'); const press = await live('approve'); assert.equal(await text(), start, 'a preview approves nothing');
      // A press that was only to see the steps, handed on by the panel before, does not become an approval here.
      await panel.approveAtView(true); assert.equal(await text(), start, 'only seen'); assert.equal(panel.state.changeset, cs);
      press.click(); await waitFor(() => panel.state.changeset !== cs && !panel.state.approving, 30000, 'approved: ' + panel.state.error); assert.equal(panel.state.error, ''); const now = await text(); assert.ok(now.includes("'KO-2'") && now.includes("'Vägg A'"), 'the person\'s press took both');
      // What is handed on says which kind of press it was.
      const heard = /** @type {any[]} */ ([]); const away = asked.stand('p-2920', { steps: () => 'a', approve: (/** @type {boolean} */ look) => heard.push(look) }); asked.pass('p-2920', 'a', true); asked.pass('p-2920', 'a'); away(); assert.deepEqual(heard, [true, false]);
      asked.pass('p-2920', 'a', true); assert.equal(asked.take('p-2920', 'b'), null); assert.deepEqual(asked.take('p-2920', 'a'), { look: true }); assert.equal(asked.take('p-2920', 'a'), null, 'once'); return tries.length + ' tries';
    } finally { if (provider) await providers.remove(provider.id).catch(() => {}); await providers.setPolicy(policy); bridge.runIfcChangeset = real.run; bridge.state = real.state; panel.destroy(); panel.el.remove(); await datasets.flushSaves(); await datasets.remove(d.id).catch(() => {}); }
  }, 90000);

  test('approval guard: an AI\'s new version of a model and a model its code leaves are refused, the person\'s own are not', async (assert) => {
    const before = new Set((await datasets.list('all')).map((d) => d.id)); await D.ensure(['bearbeta', 'draw', 'engines'], () => null);
    const base = plain(); const [[w1]] = wallsOf(base); const was = withLines(base, LINES(w1)); const signed = was.replace('Not approved', 'Approved'); const model = D.require('data/model'); const recipes = D.require('data/recipes'); const python = D.require('data/python-bridge'); const real = python.bridge.runIfcStep; const both = (/** @type {any} */ f) => { python.bridge.runIfcStep = python.PythonBridge.prototype.runIfcStep = f; }; // the person's Python and the AI's (data/ai-engines)
    const sizes = D.require('data/model-size'); const { roomBeside } = sizes; sizes.roomBeside = () => true;
    try {
      const d = await D.require('io/import').run(new File([was], 'vakt.ifc'), { format: 'model' }, null, 'Vakthuset'); const status = async () => /'KO-1'[^;]*?'(Not approved|Approved)'/.exec(new TextDecoder().decode((await model.original(d.id)).bytes))[1];
      // A step in Python writes in the file itself: an AI's is refused and nothing is left to undo, the person's own is taken.
      let next = signed; const inOwn = /** @type {boolean[]} */ ([]); both(async function () { inOwn.push(/** @type {any} */ (this) === python.bridge); return { bytes: bytes(next), info: {}, log: '' }; }); const commands = D.require('data/commands'); const step = { dataset: d.id, operation: 'ifc_python', params: { code: 'def step(model): pass' } }; const n = recipes.undoMarks(d.id).length;
      const bad = await commands.run('apply_operation', step, { ai: true, approve: async () => true }); assert.ok(!bad.ok && bad.error === t('commands.err.approval.file'), JSON.stringify(bad)); assert.deepEqual([await status(), recipes.undoMarks(d.id).length], ['Not approved', n]);
      next = was.replace("'Vägg 1.1'", "'Vägg A'"); const good = await commands.run('apply_operation', step, { ai: true, approve: async () => true }); assert.ok(good.ok, good.error);
      next = signed; const own = await commands.run('apply_operation', step, { trusted: true }); assert.ok(own.ok, own.error); assert.equal(await status(), 'Approved'); assert.deepEqual(inOwn, [false, false, true], 'only the person\'s code in the person\'s Python');
      // What code leaves: a file and a dataset of its own, for an AI and for the person.
      const left = async (/** @type {string} */ text, /** @type {boolean} */ ai, /** @type {string} */ from) => {
        const b = new python.PythonBridge(); b.ai = ai; b.mirrored.set(d.id, '1'); const files = new Map([['a.ifc', bytes(text)], ['a.ifc.json', bytes(JSON.stringify({ name: 'Lämnad', from }))]]);
        b.engine = { listdir: async () => [...files.keys()].filter((x) => !x.endsWith('.json')), readFile: async (/** @type {string} */ p) => files.get(p.split('/').pop() || ''), unlink: async () => {} }; return [(await b.collectOutputs()).length, b.refused.length];
      };
      const two = withLines(signed, "#99301=IFCAPPROVAL('KO-2','Ny',$,$,'Approved',$,$,$,$);");
      assert.deepEqual([await left(two, true, d.id), await left(signed, true, d.id), await left(signed, true, ''), await left(base, true, ''), await left(two, false, d.id)], [[0, 1], [1, 0], [1, 0], [1, 0], [1, 0]]);
      const guard = D.require('data/approval-guard'); const copy = async () => datasets.importBytes(await datasets.exportBytes(d.id)); const c1 = await copy(); assert.equal(await guard.stays(c1, [d.id]), true); const c2 = await copy(); assert.equal(await guard.stays(c2, []), false); assert.ok(!(await datasets.get(c2.id)), 'taken away again'); return 'ok';
    } finally { both(real); sizes.roomBeside = roomBeside; await D.require('data/ai-engines').end(); await datasets.flushSaves(); for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
  }, 60000);

  test('approval guard: what an AI\'s code left in Python is tried in the person\'s next run too, until Python starts anew', async (assert) => {
    const python = await D.ensure(['engines', 'draw'], () => D.require('data/python-bridge')); const files = new Map(); const before = new Set((await datasets.list('all')).map((d) => d.id));
    const engine = () => ({ python: '3', version: '0', on() { return this; }, async start() { return this; }, async mkdir() {}, async writeFile() {}, readFile: async (/** @type {string} */ p) => files.get(p.split('/').pop()), listdir: async () => [...files.keys()], unlink: async (/** @type {string} */ p) => { files.delete(p.split('/').pop()); }, run: async () => ({ ok: true, value: null }), evalJson: async () => null, shipAssets: async () => [], loadPackages: async () => [], interrupt() {}, async close() {} });
    const b = new python.PythonBridge({ createEngine: engine }); const base = plain(); const made = withLines(base, LINES(wallsOf(base)[0][0]).replace('Not approved', 'Approved'));
    const leave = () => { files.set('a.ifc', bytes(made)); files.set('a.ifc.json', bytes(JSON.stringify({ name: 'Lämnad' }))); }; const words = (/** @type {any} */ r) => r.entries.map((/** @type {any} */ e) => e.text || '').join('');
    try {
      await b.run('1', { ai: true }); leave(); const after = await b.run('2'); assert.ok(!after.entries.some((/** @type {any} */ e) => e.kind === 'dataset') && words(after).includes(t('code.session.ai', { language: 'Python' })), JSON.stringify(after.entries));
      await b.restart(); leave(); const own = await b.run('3'); assert.ok(own.entries.some((/** @type {any} */ e) => e.kind === 'dataset'), JSON.stringify(own.entries));
      // A recipe's step that an AI's command ran counts as well.
      const commands = await D.ensure(['flows'], () => D.require('data/commands')); const real = python.bridge.aiRan; const steps = python.bridge.steps;
      const cmd = commands.get('list_datasets'); const run = cmd.run; cmd.run = async () => { python.bridge.steps++; return {}; };
      try { python.bridge.aiRan = false; await commands.run('list_datasets', {}, { trusted: true }); const by = python.bridge.aiRan; await commands.run('list_datasets', {}, { ai: true }); assert.deepEqual([by, python.bridge.aiRan], [false, true]); } finally { cmd.run = run; python.bridge.aiRan = real; python.bridge.steps = steps; }
    } finally { for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('approval guard: Python itself writes the model again without touching its approvals, and one it makes is refused', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; if (!real && !(await D.ensure(['engines'], () => D.require('engines/python/catalog')).then((c) => c.cachedRuntime()).catch(() => null))) return 'skipped: Python components not cached';
    await D.ensure(['bearbeta', 'draw', 'engines'], () => null); const base = plain(); const [[w1]] = wallsOf(base); const d = await D.require('io/import').run(new File([withLines(base, LINES(w1).replace('Provsson', 'Åström'))], 'vakt2.ifc'), { format: 'model' }, null, 'Vakthus två');
    try {
      const commands = D.require('data/commands'); const ai = { ai: true, approve: async () => true }; const step = (/** @type {string} */ line) => commands.run('apply_operation', { dataset: d.id, operation: 'ifc_python', params: { code: 'def step(model):\n    ' + line } }, ai);
      const ok = await step("model.by_type('IfcWall')[0].Name = 'Vägg A'"); assert.ok(ok.ok, ok.error);
      const named = await commands.run('change_model', { dataset: d.id, steps: [{ tool: 'set_entity_attributes', id: Number(w1), attributes: { Name: 'Vägg B' } }] }, ai); assert.ok(named.ok, JSON.stringify(named));
      for (const line of ["model.create_entity('IfcApproval', Identifier='KO-2', Status='App' + 'roved')", "model.by_type('IfcApproval')[0].Status = 'App' + 'roved'", "r = model.by_type('IfcRelAssociatesApproval')[0]; r.RelatedObjects = model.by_type('IfcWall')"]) { const no = await step(line); assert.ok(!no.ok && no.error === t('commands.err.approval.file'), line + ': ' + JSON.stringify(no)); }
      const code = ['m = dm_ifc("Vakthus två")', "m.create_entity('IfcApproval', Identifier='KO-3', Status='App' + 'roved')", 'dm_ifc_write(m, "Lämnad")'].join('\n'); const left = await commands.run('run_python', { code }, ai); assert.ok(left.ok && !left.result.datasets.length && left.result.output.includes(t('python.model.person', { name: 'Lämnad' })), JSON.stringify(left)); return 'ok';
    } finally { await datasets.flushSaves(); await datasets.remove(d.id).catch(() => {}); }
  }, 240000);
})();

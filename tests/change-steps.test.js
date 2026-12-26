// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of who made each step of a change set (P-419: ai/step-writer, ui/bearbeta/change-steps): the marks in Ändringar, the
 * person's steps kept from the AI, a step mended where it stands, and the change set sent back with a comment to a mocked provider;
 * and of field paths in refs (P-116: ai/ref-paths).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.lastProvider');
  const { test } = D.require('tests/harness');
  const load = () => new Promise((resolve, reject) => { D.ensure(['ai'], resolve).catch(reject); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const wall = (over = {}) => Object.assign({ storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.5, name: 'V1' }, over);

  test('change steps: a document known by its sum is said by its name (P-2609)', async (assert) => {
    await load();
    const say = (/** @type {any} */ op) => D.require('ai/write-tools').describe(Object.assign({ tool: 'set_document', ids: [1] }, op)); const sum = 'sha256:' + 'ab'.repeat(32);
    const named = say({ identification: sum, name: 'Protokoll.pdf' }); assert.ok(named.includes('Protokoll.pdf') && !named.includes('sha256'), named);
    assert.ok(say({ identification: 'A-40.1', name: 'Plan 1' }).includes('A-40.1') && say({ identification: sum }).includes(sum), 'a number of its own stays, and a sum alone is what there is');
    const task = (/** @type {string} */ identification) => D.require('ai/write-tools').describe({ tool: 'create_task', ref: 'new-1', name: 'Taket målat', identification }); assert.ok(!task('3_92431hAAhvJO0k9RGflX').includes('3_92431h') && task('A.12').includes('A.12'), 'a GlobalId of another model is no number to read: ' + task('3_92431hAAhvJO0k9RGflX'));
  });

  test('change steps: a proposed hole is called so (P-2609)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const steps = D.require('ui/bearbeta/change-steps');
    const all = new Map([[1, { id: 1, guid: 'g1', cls: 'IfcVirtualElement', name: 'H1', type: '', storey: '', kind: 'PROVISIONFORVOID' }], [2, { id: 2, guid: 'g2', cls: 'IfcVirtualElement', name: 'L1', type: '', storey: '' }]]);
    const names = steps.namer({ datasetId: 'm', read: async (_from, keys) => new Map(keys.filter((k) => all.has(k)).map((k) => [k, all.get(k)])) });
    const ops = [{ tool: 'delete_elements', ids: [1], confirm: true }, { tool: 'delete_elements', ids: [2], confirm: true }];
    await names.ready(ops); const said = ops.map((op) => names.text(op, ops)); const line = t('ai.change.cls.IfcVirtualElement').toLowerCase();
    assert.ok(said[0].includes(t('thing.kind.PROVISIONFORVOID')) && !said[0].toLowerCase().includes(line) && said[1].toLowerCase().includes(line), said[0]);
  });

  test('change steps: in German a step that begins with an article begins with a capital', async (assert) => {
    await load(); const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); i18n.setLanguage('de', { persist: false });
    try {
      const names = D.require('ui/bearbeta/change-steps').namer({ datasetId: 'm', read: async (/** @type {any} */ _from, /** @type {any[]} */ keys) => new Map(keys.map((k) => [k, { id: k, guid: 'g' + k, cls: 'IfcRelAssignsToGroup', name: '', type: '', storey: '' }])) });
      const ops = [{ tool: 'delete_elements', ids: [7], confirm: true }]; await names.ready(ops); const said = names.text(ops[0], ops);
      assert.ok(said.startsWith('Die Beziehung IfcRelAssignsToGroup'), said); assert.ok(names.line(ops[0], ops).textContent.startsWith('Die Beziehung'), 'the line in the list too');
    } finally { i18n.setLanguage(before, { persist: false }); }
  });

  test('change steps: a road\'s speed is said in km/h by the unit the file gives, and alone where it gives none (P-2609)', async (assert) => {
    await D.ensure(['ai', 'import']); await load(); const i18n = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const steps = D.require('ui/bearbeta/change-steps'); const names = D.require('data/element-names');
    const second = (/** @type {any} */ add) => add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)'); const metre = (/** @type {any} */ add, prefix = '$') => add(`IFCSIUNIT(*,.LENGTHUNIT.,${prefix},.METRE.)`);
    const per = (/** @type {any} */ add, /** @type {number} */ length, /** @type {number} */ time) => add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${length},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${time},-1)`)}),.LINEARVELOCITYUNIT.,$)`);
    const hour = (/** @type {any} */ add) => add(`IFCCONVERSIONBASEDUNIT(#${add('IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0)')},.TIMEUNIT.,'hour',#${add(`IFCMEASUREWITHUNIT(IFCTIMEMEASURE(3600.),#${second(add)})`)})`);
    const files = [['km/h', (/** @type {any} */ add) => [per(add, metre(add, '.KILO.'), hour(add))], 1 / 3.6, ['40 km/h'], ['144', 'm/s']], ['m/s', (/** @type {any} */ add) => [per(add, metre(add), second(add))], 1, ['40 m/s', '144 km/h'], []], ['none', undefined, null, ['40'], ['km/h', 'm/s']]];
    for (const [name, units, factor, has, lacks] of /** @type {any[]} */ (files)) {
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc', units });
      const ds = await D.require('io/import').run(new File([m.text()], 'vag.ifc'), { format: 'model' }, null, 'Väg ' + name.replace('/', ' per '));
      try {
        const { unit } = await names.speed(ds.id); assert.ok(factor === null ? unit === null : Math.abs(unit - factor) < 1e-9, `${name}: ${unit}`);
        const op = { tool: 'set_properties', ids: [1], pset: 'Pset_RoadDesignCriteriaCommon', properties: { DesignSpeed: 40 } }; const namer = steps.namer({ datasetId: ds.id }); await namer.ready([op]); const said = namer.text(op, [op]);
        assert.ok(said.toLowerCase().includes(i18n.t('ifcvalue.DesignSpeed').toLowerCase()) && has.every((/** @type {string} */ x) => said.includes(x)) && !lacks.some((/** @type {string} */ x) => said.includes(x)), `${name}: ${said}`);
      } finally { await datasets.remove(ds.id); }
    }
  }, 60000);

  test('change steps: the AI takes back and mends its own steps only, and a mended step keeps its place and its ref', async (assert) => {
    await load();
    const writeTools = D.require('ai/write-tools'); const writer = D.require('ai/step-writer');
    const cs = writeTools.create('x');
    const ai = (name, args) => writer.call(cs, name, args);
    await ai('create_wall', wall());
    await ai('set_properties', { ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI30' }] });
    writeTools.call(cs, 'create_wall', wall({ start: [4, 0], end: [4, 3], name: 'Min' }), { by: 'hand' });
    assert.ok((await ai('manage_changeset', { action: 'remove_last' })).error, 'the person\'s step stays');
    const cleared = await ai('manage_changeset', { action: 'clear' });
    assert.deepEqual([cleared.removed, cs.ops.length, cs.refs], [0, 3, 2], 'and what lies before it');
    assert.deepEqual((await ai('manage_changeset', { action: 'list' })).steps.map((x) => x.made_by), ['you', 'you', 'the person, by hand'], 'the AI is told who made each');
    const list = cs.ops;
    const mended = await ai('revise_step', { step: 1, arguments: JSON.stringify(wall({ thickness: 0.3 })) });
    assert.ok(mended.ok && mended.ref === 'new-1', JSON.stringify(mended));
    assert.deepEqual([cs.ops[0].thickness, cs.ops[0].ref, cs.refs, cs.ops.length], [0.3, 'new-1', 2, 3], 'in its place, with its ref');
    assert.ok(cs.ops !== list, 'a new list, so that the draft is written');
    assert.ok((await ai('revise_step', { step: 3, arguments: JSON.stringify(wall()) })).error.includes('person'), 'the person\'s step is not mended');
    assert.ok((await ai('revise_step', { step: 1, remove: true })).error.includes('new-1'), 'a step with a ref is not taken from the middle');
    assert.ok((await ai('revise_step', { step: 1, tool: 'create_slab', arguments: '{}' })).error, 'nor made another tool\'s');
    assert.ok((await ai('revise_step', { step: 2, remove: true })).ok && cs.ops.length === 2, 'one without is');
    // A proposal to a server names the AI model only with steps of the AI's, and then with its tools (P-647).
    assert.deepEqual(writer.madeWith(cs, 'claude-test'), { aiModel: 'claude-test', toolCall: 'create_wall' }, 'the AI\'s step alone, not the person\'s');
    const mine = writeTools.create('z');
    writeTools.call(mine, 'create_wall', wall(), { by: 'hand' }); writeTools.call(mine, 'create_wall', wall({ start: [4, 0], end: [4, 3] }), { by: 'code' });
    assert.deepEqual(writer.madeWith(mine, 'claude-test'), { aiModel: null, toolCall: 'create_wall,create_wall' }, 'no AI made these');
    const alone = writeTools.create('y');
    await writer.call(alone, 'create_wall', wall());
    await writer.call(alone, 'manage_changeset', { action: 'clear' });
    assert.deepEqual([alone.ops.length, alone.refs], [0, 0], 'its own change set it clears');
  });

  test('change steps: Ändringar marks each step by hand, by code or by AI, and sends the change set back with a comment', async (assert) => {
    await load();
    const providers = D.require('ai/providers');
    const asked = [];
    D.net.virtual('tests/change-back/', (_url, init) => {
      asked.push(JSON.parse(init.body));
      const content = asked.length === 1 ? [{ type: 'tool_use', id: 'a', name: 'create_wall', input: wall({ name: 'AI-vägg' }) }]
        : asked.length === 3 ? [{ type: 'tool_use', id: 'b', name: 'revise_step', input: { step: 1, arguments: JSON.stringify(wall({ name: 'AI-vägg', thickness: 0.25 })) } }] : [{ type: 'text', text: 'Klart.' }];
      return Promise.resolve({ kind: 'text', status: 200, data: JSON.stringify({ id: 'm', content, stop_reason: content[0].type === 'text' ? 'end_turn' : 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } }) });
    });
    const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    const ds = await importer.run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Skicka tillbaka');
    const provider = await providers.save({ id: 'change-back', kind: 'anthropic', name: 'Mock', baseUrl: 'dataspatium-asset://tests/change-back', model: 'claude-test' });
    providers.setKey(provider.id, 'sk-test-back');
    await providers.setPolicy('ask');
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    const at = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
    try {
      await waitFor(() => panel.state.providers.length, 'the providers');
      panel.state.providerId = provider.id;
      await panel.ask('En vägg');
      assert.equal(panel.state.error, '', 'the question went');
      panel.add('create_wall', wall({ start: [4, 0], end: [4, 3], name: 'Min' }));
      panel.addSteps([{ tool: 'create_wall', args: wall({ start: [0, 0], end: [0, 3], name: 'Kod' }) }], { from: 'python' });
      const by = () => Array.from(panel.el.querySelectorAll('[data-ai-changes] [data-step-by]'), (x) => [x.getAttribute('data-step-by'), x.textContent]);
      assert.deepEqual(by(), [['ai', D.t('changes.by.ai')], ['hand', D.t('changes.by.hand')], ['code', D.t('changes.by.code')]], 'each step by its maker');
      const parts = D.require('ui/bearbeta/change-steps'); const from = (/** @type {string} */ x) => parts.marks({ app: { by: 'code', from: x } })[0].textContent;
      assert.deepEqual([from('sheet'), from('costs'), from('python')], [D.t('changes.by.sheet'), D.t('changes.by.file'), D.t('changes.by.code')], 'what was read from a file is not called code (G303)'); const part = (/** @type {any} */ o) => parts.backPart({ changeset: panel.state.changeset, back: { open: false, text: '' }, busy: false }, Object.assign({ send() {}, render() {} }, o));
      assert.ok(!part({ ready: false }) && part({ ready: true }), 'without an AI no button that cannot be pressed');
      at('[data-changes-back]').click();
      const field = at('[data-changes-back-comment]');
      assert.ok(at('[data-changes-back-send]').disabled, 'nothing to send without a comment');
      field.value = 'Gör väggen 250 mm'; field.dispatchEvent(new Event('input'));
      await panel.sendBack();
      const question = JSON.stringify(asked[2].messages[asked[2].messages.length - 1]);
      assert.ok(question.includes('Gör väggen 250 mm') && question.includes('1. [ai]') && question.includes('2. [hand]') && question.includes('3. [code]'), 'the comment with the numbered steps: ' + question.slice(0, 400));
      assert.ok(asked[2].tools.some((x) => x.name === 'revise_step'), 'with the tool that mends a step');
      assert.deepEqual(panel.state.changeset.ops.map((op) => [op.name, op.thickness, op.app.by]), [['AI-vägg', 0.25, 'ai'], ['Min', 0.2, 'hand'], ['Kod', 0.2, 'code']], 'the AI\'s step mended, the others as they were');
      assert.ok(!at('[data-changes-back-form]') && at('[data-changes-back]'), 'the form is put away');
      const kept = JSON.parse(JSON.stringify(panel.state.changeset));
      assert.deepEqual(D.require('ai/write-tools').restore(ds.id, kept).ops.map((op) => op.app.by), ['ai', 'hand', 'code'], 'a draft keeps who made each');
    } finally { panel.destroy(); panel.el.remove(); await providers.remove(provider.id); await datasets.remove(ds.id); }
  }, 20000);

  test('change steps: a field path in a ref takes the value from the step that made it, and what is not there is told', async (assert) => {
    await load();
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('x');
    writeTools.call(cs, 'create_wall', wall({ thickness: 0.3 }));
    const next = writeTools.call(cs, 'create_wall', wall({ start: 'new-1.end', end: ['new-1.end.0', 3], thickness: 'new-1.thickness', name: 'V2' }));
    assert.equal(next.ref, 'new-2', JSON.stringify(next));
    assert.deepEqual([cs.ops[1].start, cs.ops[1].end, cs.ops[1].thickness], [[4, 0], [4, 3], 0.3], 'the values themselves in the step');
    writeTools.call(cs, 'copy_elements', { ids: ['new-1', 'new-2'], dx: 0, dy: 5, dz: 0 });
    writeTools.call(cs, 'set_properties', { ids: ['new-3.ids.1', 'new-3.refs.0'], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI30' }] });
    assert.deepEqual(cs.ops[3].ids, ['new-2', 'new-3'], 'lists from 0');
    const wrong = (args) => String(writeTools.call(cs, 'create_wall', wall(args)).error || '');
    assert.ok(wrong({ start: 'new-1.slut' }).includes('storey, start, end'), 'an unknown field names those there are');
    assert.ok(!wrong({ start: 'new-1.slut' }).includes('slut'), 'without quoting the path');
    assert.ok(wrong({ start: 'new-9.end' }).includes('new-9'), 'an unknown ref');
    assert.ok(wrong({ start: ['new-1.end.2', 0] }).includes('counted from 0'), 'a place past the end of a list');
    assert.deepEqual(writeTools.rebase({ start: 'new-1.end', ids: ['new-1', 7], properties: [{ name: 'a', value: 'new-2.name' }] }, 3), { start: 'new-4.end', ids: ['new-4', 7], properties: [{ name: 'a', value: 'new-5.name' }] }, 'paths move with the refs');
    return 'ok';
  });

  test('change steps: what one step made is said once with how many it is, and an opening whose size its type has says no size (P-2542)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const names = D.require('ui/bearbeta/change-steps').namer({ datasetId: 'm', read: async () => new Map() });
    const copy = { tool: 'copy_elements', ids: [1, 2, 3], dx: 1, dy: 0, dz: 0, refs: ['new-1', 'new-2', 'new-3'] }; const of = (ids) => ({ tool: 'delete_elements', ids, confirm: true }); const ops = [copy, of(['new-1', 'new-2', 'new-3']), of(['new-1'])]; await names.ready(ops);
    const one = t('ai.change.thing.step', { what: t('ai.change.thing.new'), n: 1 }); const all = t('ai.change.thing.step', { what: t('ai.change.thing.news', { n: 3 }), n: 1 });
    const [many, single] = [names.text(ops[1], ops), names.text(ops[2], ops)]; assert.ok(many.includes(all) && !many.includes(one), many); assert.ok(single.includes(one), single);
    const door = { tool: 'create_opening', ref: 'new-4', wall_id: 1, offset: 2, width: null, height: null, sill: 0, fill: 'door', name: 'Entré', type: null }; const say = D.require('ai/write-tools').describe;
    assert.ok(!/–|×/.test(say(door)) && say(door).includes('2'), say(door)); assert.ok(/×/.test(say(Object.assign({}, door, { width: 0.9, height: 2.1 }))), 'given, it is said');
    return many;
  });

  test('change steps: two things of the same name, class and storey are told apart by where they lie, and what comes from another file has its name (P-1855, G309)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const steps = D.require('ui/bearbeta/change-steps');
    const wallOf = (id, storey = 'Plan 1') => ({ id, guid: 'g' + id, cls: 'IfcWall', name: 'IV', type: '', storey }); const all = new Map([[1, wallOf(1)], [2, wallOf(2)], [3, wallOf(3, 'Plan 2')], [4, { ...wallOf(4), name: 'YV' }]]);
    const storeys = [{ axes: [{ id: 1, pts: [[0, 0], [4, 0]] }], outlines: [{ id: 2, rings: [[[6, 1], [8, 1], [8, 3], [6, 3]]] }], fills: [] }]; let read = 0; let plans = null;
    const place = (id) => steps.placeIn(plans, id); assert.equal(place(1), '');
    const names = steps.namer({ datasetId: 'm', read: async (from, keys) => (from === 'm' ? new Map(keys.filter((k) => all.has(k)).map((k) => [k, all.get(k)])) : new Map([['0Typ000000000000000001', { id: 9, guid: '0Typ000000000000000001', cls: 'IfcDoorType', name: 'D-10', type: '', storey: '' }]])), placeOf: place, readPlaces: async () => { read += 1; plans = storeys; } });
    const del = (id) => ({ tool: 'delete_elements', ids: [id], confirm: true }); const ops = [del(1), del(4)];
    await names.ready(ops); assert.equal(read, 0, 'nothing alike, nothing read'); assert.ok(!/ x /.test(names.text(ops[0], ops)), names.text(ops[0], ops));
    const more = ops.concat(del(2), del(3)); await names.ready(more); assert.equal(read, 1, 'the plans once'); const said = more.map((op) => names.text(op, more));
    assert.ok(said[0].includes(place(1)) && said[2].includes(place(2)) && place(1) !== place(2), JSON.stringify(said)); assert.ok(said[0].includes('Plan 1') && said[3].includes('Plan 2') && !said[3].includes(' x '), 'the storey where they differ: ' + said[3]); assert.ok(!/ x |Plan/.test(said[1]), 'one alone as before');
    const take = [{ tool: 'append_type', library: 'L', type: '0Typ000000000000000001' }]; await names.ready(take); assert.ok(names.text(take[0], take).includes('D-10'), names.text(take[0], take));
    assert.equal(t('ai.change.thing.place', { x: '1', y: '2' }).includes('{'), false);
    return JSON.stringify(said);
  });

  test('change steps: in the narrow layouts the folded steps and a short button in the view are 44 px for a finger (P-2465)', async (assert) => {
    if (innerWidth >= 1100) return 'skipped: a wide window';
    await load(); const importer = D.require('io/import'); const datasets = D.require('data/datasets'); D.require('ui/components');
    const ds = await importer.run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Pekytor'); const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', changesApart: true, preview: () => {} });
    const box = document.createElement('div'); box.className = 'dm-shell'; Object.assign(box.style, { display: 'block', position: 'fixed', left: '0', top: '0', width: '360px', height: '600px', overflow: 'auto', zIndex: '99999' }); const right = document.createElement('div'); right.className = 'dm-right'; Object.assign(right.style, { position: 'static', transform: 'none', visibility: 'visible' }); right.append(panel.changesEl || panel.el);
    const center = document.createElement('div'); center.className = 'dm-center'; const show = D.require('ui/basic').button({ label: 'Visa', size: 'sm' }); center.append(show); box.append(center, right); document.body.append(box);
    try {
      for (let i = 0; i < 30; i++) panel.add('create_wall', wall({ start: [i, 0], end: [i, 3], name: 'V' + i }));
      const line = await waitFor(() => box.querySelector('[data-ai-steps-run] summary'), 'the steps'); assert.ok(line.getBoundingClientRect().height >= 43.5, 'the row: ' + line.getBoundingClientRect().height); assert.equal(getComputedStyle(line).display, 'list-item', 'with its triangle');
      const r = /** @type {HTMLElement} */ (show.querySelector('button')).getBoundingClientRect(); assert.ok(r.width >= 43.5 && r.height >= 43.5, `Visa: ${r.width}×${r.height}`);
    } finally { panel.destroy && panel.destroy(); box.remove(); await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('change steps: a press at the foot of a long list goes to the button that is seen, and the keyboard never to a step hidden under the buttons (P-2341)', async (assert) => {
    await load(); const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    const ds = await importer.run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Lång lista');
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', changesApart: true, preview: () => {} });
    // The inspector's body, as narrow as a phone lets it be and as wide as at a desk.
    const box = document.createElement('div'); box.className = 'dm-pane-body'; box.append(panel.changesEl || panel.el);
    Object.assign(box.style, { position: 'fixed', left: '0', top: '0', height: '420px', overflow: 'auto', zIndex: '99999', background: 'var(--dm-surface)' }); document.body.append(box);
    // A press begun in another test and never let go is no press here.
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    try {
      for (let i = 0; i < 30; i++) panel.add('create_wall', wall({ start: [i, 0], end: [i, 3], name: 'V' + i }));
      const drops = () => /** @type {any[]} */ (Array.from(box.querySelectorAll('[data-changes-step-drop] button, button[data-changes-step-drop]')));
      // So many alike are folded together: opened, as a person does to read them.
      const fold = await waitFor(() => box.querySelector('[data-ai-steps-run] details'), 'the steps'); /** @type {any} */ (fold).open = true; await waitFor(() => drops().length === 30, 'each step'); /** Asked for each time: the card is drawn anew when the draft is kept. */ const bar = () => /** @type {any} */ (box.querySelector('[data-ai-change-buttons]')); let hidden = 0;
      for (const width of [280, 390, 600]) {
        box.style.width = width + 'px'; await wait(50); assert.ok(box.scrollHeight > box.clientHeight + 100, 'longer than the panel');
        for (let top = 0; top <= box.scrollHeight - box.clientHeight; top += 29) {
          box.scrollTop = top; const foot = bar().getBoundingClientRect(); const inner = box.getBoundingClientRect();
          for (const x of drops()) {
            const r = x.getBoundingClientRect(); if (r.bottom <= inner.top || r.top >= inner.bottom) continue;
            for (const y of [r.top + 2, r.top + r.height / 2, r.bottom - 2]) {
              if (y <= inner.top + 1 || y >= inner.top + box.clientHeight - 1 || Math.abs(y - foot.top) < 1) continue;
              const hit = document.elementFromPoint(r.left + r.width / 2, y); const under = y > foot.top;
              if (under) hidden += 1; const button = hit && hit.closest('button'); const middle = y > r.top + 3 && y < r.bottom - 3;
              assert.ok(under ? button !== x && !drops().includes(button) : button === x || (!middle && !button), `step ${x.getAttribute('aria-label')} at ${width}, ${top}: ${hit && hit.outerHTML.slice(0, 80)}`);
            }
          }
        }
        // Forward and back, as Tab goes: what has the focus is seen whole.
        for (const x of [...drops(), ...drops().reverse()]) {
          x.blur(); x.focus(); x.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); const r = x.getBoundingClientRect(); assert.ok(r.bottom <= bar().getBoundingClientRect().top + 0.5 && r.top >= box.getBoundingClientRect().top - 0.5, `the focus seen at ${width}: ${x.getAttribute('aria-label')} ${Math.round(r.top)}–${Math.round(r.bottom)}, the buttons from ${Math.round(bar().getBoundingClientRect().top)}`);
        }
      }
      // A press on one half under the edge: nothing moves between the press and the release.
      const last = drops()[0]; last.blur(); box.scrollTop += Math.round(last.getBoundingClientRect().top - box.getBoundingClientRect().top) + 8; const stood = box.scrollTop;
      last.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); last.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); assert.equal(box.scrollTop, stood, 'the list stands still under the pointer'); last.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      assert.ok(hidden > 20, 'steps were under the buttons: ' + hidden); const ground = getComputedStyle(bar()).backgroundColor; assert.ok(/^rgb\(/.test(ground), 'and not seen through them: ' + ground);
    } finally { panel.destroy(); box.remove(); await datasets.remove(ds.id); }
  }, 60000);
})();

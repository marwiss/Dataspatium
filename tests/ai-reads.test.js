// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what an AI reads and is answered when it works on a model: the operation nearest to a name that none has, and the one that
 * takes the fields that were sent (P-3030); the arguments of each read tool (P-3035); the core's words in the app's language, and the missing
 * coordinate system once (P-3028, P-3032); IFC classes by Swedish and German words (P-3036). Python never starts. Made-up data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const commands = D.require('data/commands');
  const groups = () => D.ensure(['flows', 'import', 'engines', 'recipes', 'model-new', 'ai', 'ai-tools']);

  test('ai reads: a name that no operation has is told with the nearest, and a wrong field with the operation that takes it (P-3030)', async (assert) => {
    await groups(); const writeTools = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const cs = writeTools.create('near');
    const err = (/** @type {string} */ name, /** @type {any} */ args) => String(writeTools.call(cs, name, args).error);
    for (const [name, right] of [['create_column', 'create_element'], ['create_footing', 'create_footings'], ['move_elements', 'transform_elements'], ['create_window', 'create_opening']]) assert.ok(new RegExp(`^there is no operation ${name}; nearest are .*\\b${right}\\b`).test(err(name, {})), err(name, {}));
    assert.equal(err('xyzzyq', {}), 'there is no operation xyzzyq'); assert.ok(!err('<b>x</b>', {}).includes('<b>'), 'only a plain name is repeated');
    const material = err('set_material', { ids: ['a'], material: 'Tegel' }); const said = words.wordsOf(material);
    assert.ok(/has no such field: |no operation set_material/.test(material) && /\bassign\b/.test(material), material); assert.ok(said !== material && said.includes('assign') && !said.includes('nearest'), 'in the app\'s language: ' + said);
    const field = err('edit_element', { id: 'a', lean: 5, 'x"y': 1 }); assert.ok(/no such field: lean and 1 more of those given; its fields are .*slant/.test(field), field); assert.ok(!/such field/.test(words.wordsOf(field)), words.wordsOf(field)); assert.equal(cs.ops.length, 0);
    const m = await datasets.create({ name: 'Läsprovets hus', columns: [{ name: 'id', type: 'integer' }], rows: [[1]], kind: 'model' });
    try {
      let asks = 0; const no = await commands.run('model.create_column', { dataset: m.id }, { approve: async () => { asks++; return true; } });
      assert.ok(!no.ok && !asks && no.error.startsWith(t('commands.err.model.tool', { name: 'create_column' })) && no.error.includes('model.create_element'), no.error);
      const row = await commands.run('describe_operation', { operation: 'model.create_footing' }); assert.ok(!row.ok && row.error.includes('model.create_footings'), row.error);
      const tried = await commands.run('check_model_changes', { dataset: m.id, steps: [{ tool: 'create_column', arguments: {} }], preview: false }); assert.ok(tried.ok && tried.result.wrong === 1, JSON.stringify(tried));
      const [step] = tried.result.steps; assert.equal(step.error, words.wordsOf(step.core_error)); assert.ok(step.error !== step.core_error && step.error.includes('create_element'), JSON.stringify(step));
    } finally { await datasets.remove(m.id); }
    return 'ok';
  }, 60000);

  test('ai reads: each read tool\'s arguments stand in the list and in query_model, a wrong one is told, and no title is cut inside a sentence (P-3035)', async (assert) => {
    await groups(); const list = (await commands.run('list_operations', { group: 'model', text: null })).result.operations; const tools = D.require('ai/model-tools').TOOLS; const about = JSON.stringify(D.require('data/command-register').COMMANDS.find((/** @type {any} */ c) => c.name === 'query_model'));
    const reads = list.filter((/** @type {any} */ o) => !o.writes); assert.ok(reads.length > 5, 'the read tools');
    for (const o of reads) {
      const own = Object.keys(tools.find((/** @type {any} */ x) => x.name === o.id).parameters.properties || {});
      assert.deepEqual(o.arguments, own, o.id); assert.ok(!own.length || about.includes(o.id) && own.every((k) => about.includes(k)), o.id + ' in query_model: ' + own.join());
    }
    for (const o of list) assert.ok(/[.!?)…]$/.test(o.title), o.id + ': ' + o.title); assert.ok(list.filter((/** @type {any} */ o) => o.writes).every((/** @type {any} */ o) => !('arguments' in o) && !/…$/.test(o.title)));
    const found = (await commands.run('list_operations', { group: 'model', text: 'pipe' })).result.operations.slice(0, 4).map((/** @type {any} */ o) => o.id); assert.ok(found.includes('create_run'), found.join());
    const m = await datasets.create({ name: 'Argumentprovets hus', columns: [{ name: 'id', type: 'integer' }], rows: [[1]], kind: 'model' });
    try {
      const odd = await commands.run('query_model', { dataset: m.id, tool: 'search_ifc_class', arguments: '{"text":"sink"}' }); assert.ok(!odd.ok && odd.error.includes('text') && odd.error.includes('query'), odd.error);
      const lost = await commands.run('query_model', { dataset: m.id, tool: 'find_element', arguments: '{}' }); assert.ok(!lost.ok && lost.error.includes(t('commands.err.model.tool', { name: 'find_element' })), lost.error);
    } finally { await datasets.remove(m.id); }
    return 'ok';
  }, 60000);

  test('ai reads: the missing coordinate system is told once for each model, and the core\'s words come in the app\'s language with the original beside (P-3028, P-3032)', async (assert) => {
    await groups(); const answers = D.require('ai/answer-words'); const crs = 'GRF003: the model has no coordinate reference system yet; place it with set_site and an EPSG code';
    try {
      answers.forget(); assert.deepEqual(answers.notes('a', [crs, crs]), [t('core.note.crs')]); assert.deepEqual(answers.notes('a', [crs]), []); assert.deepEqual(answers.once('b', [crs]), [crs], 'another model has its own'); assert.deepEqual(answers.notes('a', null), []);
      const unknown = answers.error("unknown operation 'make_magic'"); assert.deepEqual(unknown, { error: t('core.err.operation', { op: 'make_magic' }), core_error: "unknown operation 'make_magic'" });
      const plain = answers.error('zyx has no words'); assert.ok(plain.error.includes('zyx has no words') && !('core_error' in plain), 'what has no words of the app is told as it is, once');
    } finally { answers.forget(); }
    return 'ok';
  }, 60000);

  test('ai reads: a Swedish or a German word finds the IFC class, an English one is left to the documentation\'s search (P-3036)', async (assert) => {
    await groups(); const { find } = D.require('data/class-words'); const first = (/** @type {string} */ word) => { const [x] = find(word); return x ? [x.cls, x.kind].filter(Boolean).join(' ') : ''; };
    for (const [word, cls] of [['tvättställ', 'IfcSanitaryTerminal WASHHANDBASIN'], ['Waschbecken', 'IfcSanitaryTerminal WASHHANDBASIN'], ['WC', 'IfcSanitaryTerminal TOILETPAN'], ['Geländer', 'IfcRailing GUARDRAIL'], ['ledstång', 'IfcRailing HANDRAIL'], ['elcentral', 'IfcElectricDistributionBoard'], ['innertak', 'IfcCovering CEILING'], ['handrail', '']]) assert.equal(first(word), cls, word);
    return 'ok';
  }, 60000);
})();

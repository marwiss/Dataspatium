// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
'use strict';
/* P-2473: the default values of the BCF lists are shown in the person's language and kept as they are in the data. */
(function () {
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ui = D.require('ui/i18n'); const { t } = ui;

  test('bcf words: every default has a word in Swedish and English, by the server\'s spelling in its own list', async (assert) => {
    const { DEFAULTS, word } = await D.ensure(['issues'], () => D.require('data/bcf-words'));
    const byLanguage = (code) => ui.keys(code).filter((k) => k.startsWith('bcf.word.'));
    const wanted = Object.entries(DEFAULTS).flatMap(([list, vs]) => vs.map((v) => `bcf.word.${list}.${v.toLowerCase().replace(/ /g, '_')}`)).sort();
    for (const code of ['sv', 'en']) if (ui.loaded().includes(code)) assert.deepEqual(byLanguage(code).sort(), wanted, code);
    assert.equal(word('topic_status', 'In progress'), t('bcf.word.topic_status.in_progress'));
    assert.equal(word('responsible', 'Structural'), t('bcf.word.topic_label.structural'), 'a label chosen as the responsible party');
    // The project's own values, another spelling, another list and a user are shown as they are.
    for (const [field, v] of [['topic_status', 'Ska åtgärdas'], ['topic_status', 'open'], ['topic_type', 'Error'], ['priority', 'Open'], ['assigned_to', 'Open'], ['topic_status', 'constructor'], ['constructor', 'Open']]) assert.equal(word(field, v), v, `${field} ${v}`);
    assert.deepEqual([word('topic_status', null), word('topic_status', undefined), word('topic_status', '')], ['', '', '']);
    return 'ok';
  });

  test('bcf words: a default whose word is another value of the list keeps its own, so that two never look the same', async (assert) => {
    const { word } = await D.ensure(['issues'], () => D.require('data/bcf-words'));
    const said = t('bcf.word.topic_status.open');
    assert.equal(word('topic_status', 'Open', ['Open', 'Closed']), said);
    assert.equal(word('topic_status', 'Open', ['Open', said === 'Open' ? 'OPEN' : said.toUpperCase()]), 'Open');
    return 'ok';
  });

  test('bcf words: a choice shows the word and holds the project\'s own value', async (assert) => {
    const fields = await D.ensure(['issues'], () => D.require('ui/bearbeta/issue-fields'));
    const form = fields.create({ topic_type: ['Issue', 'Krock'], topic_status: ['Open', 'Closed'], topic_label: ['Architecture', 'K'], priority: ['High'], users: ['Open'], stage: ['Design'] }, { required: ['topic_type', 'topic_status'], initial: { priority: 'High', labels: 'Architecture', assigned_to: 'Open', stage: 'Design' } });
    const shown = (name) => form.inputs[name].options.map((o) => [o.value, o.label]);
    assert.deepEqual(shown('topic_type'), [['Issue', t('bcf.word.topic_type.issue')], ['Krock', 'Krock']]);
    assert.deepEqual(shown('topic_status'), [['Open', t('bcf.word.topic_status.open')], ['Closed', t('bcf.word.topic_status.closed')]]);
    assert.deepEqual(shown('assigned_to').pop(), ['Open', 'Open'], 'a user is never a word');
    assert.deepEqual(form.values(), { topic_type: 'Issue', topic_status: 'Open', priority: 'High', assigned_to: 'Open', stage: 'Design', labels: ['Architecture'] }, 'what is sent');
    return 'ok';
  });

  test('bcf words: Ärenden counts by the raw values and shows the words, and the table saved keeps them raw', async (assert) => {
    const { issues, words } = await D.ensure(['issues'], () => ({ issues: D.require('data/issues'), words: D.require('data/bcf-words') }));
    const datasets = D.require('data/datasets');
    const topics = [{ guid: 'a', title: 'A', topic_status: 'Open', labels: ['Safety'] }, { guid: 'b', title: 'B', topic_status: 'Closed' }];
    const table = issues.tableOf(topics, new Map(), new Map());
    const meta = await datasets.create({ name: 'Ärendeord', columns: table.columns.map((name) => ({ name, type: 'text' })), rows: table.rows });
    try {
      const out = await issues.summary(meta.id, ['topic_status']);
      assert.deepEqual(out.rows.map((r) => r[0]).sort(), ['Closed', 'Open']);
      const card = (await D.ensure(['cards'], () => D.require('ui/kinds/insight-cards'))).bcfCard({ ui: Object.assign({}, D.require('ui/base'), D.require('ui/basic')), store: { get: () => ({ datasets: [] }) }, shell: {} }, meta);
      for (let i = 0; i < 200 && !card.querySelector('dm-badge'); i++) await new Promise((r) => setTimeout(r, 25));
      const badges = Array.from(card.querySelectorAll('dm-badge')).map((b) => String(b.getAttribute('text') || b.textContent)).join('|');
      assert.ok(['Open', 'Closed'].every((v) => badges.includes(words.word('topic_status', v) + ' · 1')), badges);
      const report = await D.ensure(['dela'], () => D.require('docgen/issues-report')); const html = await (await report.pageFor(meta.id)).text();
      assert.ok(html.includes('data-status="Open"') && html.includes(`dm-ir-meta">${words.word('topic_status', 'Open')}`), 'the report says the word and keeps the value');
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  }, 30000);

  test('bcf words: a BCF file and the picture\'s legend: raw in the file and in the chart, words in the picture', async (assert) => {
    const { bcfXml, issues } = await D.ensure(['issues'], () => ({ bcfXml: D.require('data/bcf-xml'), issues: D.require('data/issues') }));
    const bytes = await (await bcfXml.write([{ topic: { guid: bcfXml.newGuid(), title: 'A', topic_type: 'Issue', topic_status: 'Open', priority: 'High', labels: ['Architecture'], stage: 'Design', creation_date: '2026-01-02T03:04:05Z', creation_author: 'granskare' }, comments: [], viewpoints: [] }])).arrayBuffer();
    const topic = (await bcfXml.read(bytes)).topics[0];
    assert.deepEqual([topic.topic_type, topic.topic_status, topic.priority, topic.labels, topic.stage], ['Issue', 'Open', 'High', ['Architecture'], 'Design']);
    const { legend } = issues.colorGroups([{ guid: 'a', topic_status: 'Open' }], new Map([['a', [{ guid: 'g' }]]]), new Map([['g', 1]]));
    assert.equal(legend[0].status, 'Open', 'the chart keeps the status');
    return 'ok';
  }, 20000);
})();

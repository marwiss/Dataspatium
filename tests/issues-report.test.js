// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for issues in Söka and Dela: a question about what state an issue is in (open, in progress, done, not done, overdue, the
 * Swedish review statuses too), and an issues report published as a page of its own through the review. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const COLS = ['guid', 'title', 'topic_type', 'topic_status', 'priority', 'assigned_to', 'due_date', 'description', 'element_guid', 'element_typ', 'element_namn', 'element_vaning'];
  /** Five issues: open and late (two elements), in progress, done though late, a Swedish review status, and one without a status. */
  const ROWS = [
    ['g1', 'Dörr <saknas>', 'Fel', 'Open', 'Hög', 'A', '2001-01-01', 'Beskrivning & mer', 'e1', 'IfcDoor', 'D1', 'Plan 1'],
    ['g1', 'Dörr <saknas>', 'Fel', 'Open', 'Hög', 'A', '2001-01-01', 'Beskrivning & mer', 'e2', 'IfcWall', 'V1', 'Plan 1'],
    ['g2', 'Fönster', 'Fråga', 'In Progress', '', '', '2999-01-01', '', null, null, null, null],
    ['g3', 'Tak', 'Fel', 'Closed', '', '', '2001-01-01', '', null, null, null, null],
    ['g4', 'Granskning', 'Kommentar', 'Ny kommentar', '', '', '', '', null, null, null, null],
    ['g5', 'Okänt', 'Fel', 'Kanske', '', '', '', '', null, null, null, null],
  ];
  async function make(name) {
    const meta = await datasets.create({ name, columns: COLS.map((n) => ({ name: n, type: 'text' })), rows: ROWS });
    created.push(meta.id);
    return meta;
  }

  test('question: an issue by its state', async (assert) => {
    const qb = D.require('analysis/querybuilder');
    const meta = await make('Ärendefrågor');
    assert.ok(await D.require('data/facets').has(meta.id, 'bcf'), 'seen as issues');
    const titles = async (state) => {
      const spec = Object.assign(qb.empty(meta.id), { columns: [{ source: 0, column: 'guid' }], where: { op: 'and', items: [{ special: 'bcf', state }] } });
      const res = await qb.run(spec);
      assert.equal(spec.where.items[0].rowids, undefined, 'the rows are not kept in the question');
      return Array.from(new Set(res.values.map((v) => v[0]))).sort();
    };
    assert.deepEqual(await titles('open'), ['g1', 'g4', 'g5'], 'open, the review status and one whose status is unknown too');
    assert.deepEqual(await titles('progress'), ['g2']);
    assert.deepEqual(await titles('done'), ['g3']);
    assert.deepEqual(await titles('notdone'), ['g1', 'g2', 'g4', 'g5'], 'not done includes an unknown status');
    assert.deepEqual(await titles('overdue'), ['g1'], 'a passed date on a done issue is not overdue');
    const spec = Object.assign(qb.empty(meta.id), { columns: [{ source: 0, column: 'guid' }], where: { op: 'and', items: [{ special: 'bcf', state: 'open' }, { source: 0, column: 'element_typ', cmp: '=', value: 'IfcWall' }] } });
    assert.deepEqual((await qb.run(spec)).values, [['g1']], 'with an ordinary condition');
    assert.ok(qb.describe(spec, await qb.metasFor(spec)).includes(t('fraga.special.bcf')), 'says what it is');
    return 'ok';
  }, 30000);

  test('issues report: counts, states, overdue first, elements and everything escaped', async (assert) => {
    const report = await D.ensure(['dela'], () => D.require('docgen/issues-report'));
    const meta = await make('Ärenderapport <b>');
    const data = await report.collect(meta.id);
    assert.equal(data.total, 5);
    assert.deepEqual(data.counts, [2, 1, 1, 1], 'open, in progress, done, unknown');
    assert.equal(data.overdue, 1);
    assert.deepEqual(data.issues.find((x) => x.guid === 'g1').elements.map((e) => e.guid), ['e1', 'e2'], 'one issue with its elements');
    const html = await (await report.pageFor(meta.id)).text(); assert.ok(html.includes(`<strong>3</strong>${t('issues.report.open')}`), 'one whose status says nothing is counted with the open');
    assert.ok(html.includes('Dörr &lt;saknas&gt;') && !html.includes('Dörr <saknas>'), 'the title is escaped');
    assert.ok(html.includes('Beskrivning &amp; mer'), 'and the description');
    assert.ok(!html.includes('Ärenderapport <b>'), 'and the name');
    assert.ok(html.includes('IfcDoor D1 Plan 1'), 'the elements');
    assert.ok(html.includes(t('issues.report.due.late', { date: '2001-01-01' })), 'the late one is marked');
    assert.ok(html.indexOf(t('issues.report.rank.0')) < html.indexOf(t('issues.report.rank.1')) && html.lastIndexOf(t('issues.report.rank.3')) < html.lastIndexOf(t('issues.report.rank.2')), 'open first, done last');
    assert.ok(!/<script[^>]+src=|<link[^>]+href=|<img[^>]+src="?https?:/.test(html), 'asks the network for nothing');
    return 'ok';
  }, 30000);

  test('issues report: offered in Publicera and goes through the review', async (assert) => {
    const meta = await make('Rapportärenden');
    const plain = await datasets.create({ name: 'Inga ärenden här', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] });
    created.push(plain.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset');
      const real = shell.ctx.services.files.download;
      const got = [];
      shell.ctx.services.files.download = (blob, name) => { got.push({ blob, name }); };
      try {
        shell.activate('dela');
        const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"], .dm-center dm-tabs button')).find((b) => b.textContent.trim() === t('dela.tabs.publish')), 3000, 'the tab');
        /** @type {HTMLElement} */ (tab).click();
        const heading = await waitFor(() => Array.from(root.querySelectorAll('h4')).find((x) => x.textContent === t('dela.publish.issues')), 5000, 'the issue reports');
        const rows = [];
        for (let el = heading.nextElementSibling; el && el.tagName !== 'H4'; el = el.nextElementSibling) rows.push(...Array.from(el.querySelectorAll('.dm-row')));
        assert.ok(rows.some((r) => r.textContent.includes('Rapportärenden')), 'the issues are offered');
        assert.ok(!rows.some((r) => r.textContent.includes('Inga ärenden här')), 'a plain table is not');
        /** @type {HTMLElement} */ (rows.find((r) => r.textContent.includes('Rapportärenden')).querySelector('dm-button button')).click();
        // The review opens when something looks like personal data; it is answered by keeping everything.
        await waitFor(() => got.length === 1 || document.querySelector('dialog[open]'), 8000, 'the review or the page');
        const dialog = document.querySelector('dialog[open]');
        if (got.length === 0 && dialog) {
          const go = Array.from(dialog.querySelectorAll('dm-button')).filter((b) => b.getAttribute('variant') === 'primary').pop();
          /** @type {HTMLElement} */ (go.querySelector('button')).click();
        }
        await waitFor(() => got.length === 1, 8000, 'the page');
      } finally { shell.ctx.services.files.download = real; }
      assert.ok(got[0].name.endsWith('.html'));
      assert.ok((await got[0].blob.text()).includes('Fönster'), 'the report');
      assert.ok(!shell.store.get().datasets.some((d) => d.id !== meta.id && d.name === 'Rapportärenden'), 'and no copy is left behind');
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 30000);

  test('issues report: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of created) if (id) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  }, 60000);
})();

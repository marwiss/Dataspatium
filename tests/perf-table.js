// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sorting and filtering a large table, measured on demand (tests/perf.html?part=table, ?rows= for another size): the pages of
 * data/datasets by themselves, and the same in Bearbeta's table with the browser's long tasks (over 50 ms on the page, which
 * CLAUDE.md does not allow; Edge and Chrome only). The goals are reported, not enforced. On GitHub: a commit whose message has
 * [perf], pushed to prov/<branch>, runs it too (.github/workflows/tests.yml).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const ROWS = Math.max(1000, Number(new URLSearchParams(location.search).get('rows')) || 1000000);
  const COLS = 20;
  const CHUNK = 50000;
  const GOAL = 200;
  const columns = ['kommun', 'kod', 'ar'].concat(Array.from({ length: COLS - 3 }, (_, i) => `v${i + 1}`));
  const types = columns.map((n, i) => (i < 2 ? 'text' : i === 2 || i % 2 === 1 ? 'integer' : 'number'));
  const row = (i) => columns.map((_n, c) => (c === 0 ? 'Kommun ' + String((i % 290) + 1).padStart(3, '0') : c === 1 ? String(100 + (i % 290)).padStart(4, '0') : c === 2 ? 2000 + (i % 25)
    : c % 2 === 1 ? (i * 7919 + c * 104729) % 100000 : ((i * 31 + c) % 10000) / 100));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let id = '';
  const lines = [];
  async function timed(label, work) {
    const t0 = performance.now();
    const out = await work();
    const ms = performance.now() - t0;
    lines.push(`${label} ${Math.round(ms)} ms${ms <= GOAL ? '' : ' (över målet)'}`);
    return out;
  }
  /** The page and the count as one plain query each, what data/datasets asked before 2026-12-22: the measure to compare with. */
  const plainPage = (engine, order, offset, search) => engine.exec(`select rowid, ${columns.join(', ')} from data${search ? ' where ' + plainFilter : ''} order by ${order} nulls last, rowid limit 100 offset ${offset}`, search ? columns.map(() => `%${search}%`) : undefined);
  const plainFilter = '(' + columns.map((c) => `cast(${c} as text) like ?`).join(' or ') + ')';
  const told = () => lines.splice(0).join('; ');

  test(`perf: tabellen med ${ROWS} rader × ${COLS} kolumner`, async (assert) => {
    const rows = (start) => Array.from({ length: Math.min(CHUNK, ROWS - start) }, (_, i) => row(start + i));
    const meta = await datasets.create({ name: 'Prestanda tabell', columns: columns.map((n, i) => ({ name: n, type: types[i], label: n })), rows: rows(0), source: { kind: 'perf' } });
    id = meta.id;
    for (let start = CHUNK; start < ROWS; start += CHUNK) await datasets.appendRows(id, { columns, rows: rows(start) }, { mode: 'append' });
    await datasets.flushSaves();
    assert.equal(await datasets.count(id), ROWS);
    return 'ok';
  }, 900000);

  test('perf: sorterade sidor (mål 200 ms per sida)', async (assert) => {
    const middle = Math.floor(ROWS / 2);
    const handle = await datasets.ensureOpen(id);
    await timed('osorterad i mitten', () => datasets.query(id, { limit: 100, offset: middle }));
    const first = await timed('första sorterade sidan (utan index)', () => datasets.query(id, { limit: 100, orderBy: 'v1', dir: 'desc' }));
    assert.equal(first.length, 100);
    await timed('indexet som görs efter den', () => handle.engine.exec('select 1'));
    for (const [label, column, dir] of [['tal fallande', 'v1', 'desc'], ['tal stigande', 'v1', 'asc']]) {
      await timed(`${label}, överst`, () => datasets.query(id, { limit: 100, orderBy: column, dir }));
      const page = await timed(`${label}, mitten`, () => datasets.query(id, { limit: 100, offset: middle, orderBy: column, dir }));
      const values = page.map((r) => r[columns.indexOf(column)]);
      assert.deepEqual(values, values.slice().sort((a, b) => (dir === 'asc' ? a - b : b - a)), 'in order');
    }
    await timed('jämför: vanlig fråga, tal fallande, mitten', () => plainPage(handle.engine, 'v1 desc', middle));
    await timed('text, första sidan', () => datasets.query(id, { limit: 100, orderBy: 'kommun' }));
    await timed('indexet på text', () => handle.engine.exec('select 1'));
    await timed('text fallande, mitten', () => datasets.query(id, { limit: 100, offset: middle, orderBy: 'kommun', dir: 'desc' }));
    await timed('jämför: vanlig fråga, text fallande, mitten', () => plainPage(handle.engine, 'kommun desc', middle));
    return told();
  }, 300000);

  test('perf: textfiltret', async (assert) => {
    const n = await timed('räkna träffar på text', () => datasets.count(id, { search: 'Kommun 007' }));
    assert.equal(n, Math.ceil((ROWS - 6) / 290));
    const handle = await datasets.ensureOpen(id);
    await timed('jämför: vanlig räkning', () => handle.engine.exec(`select count(*) from data where ${plainFilter}`, columns.map(() => '%Kommun 007%')));
    await timed('sida av träffarna', () => datasets.query(id, { limit: 100, search: 'Kommun 007' }));
    await timed('träffarna sorterade', () => datasets.query(id, { limit: 100, search: 'Kommun 007', orderBy: 'v1', dir: 'desc' }));
    await timed('jämför: vanlig fråga, sorterade', () => plainPage(handle.engine, 'v1 desc', 0, 'Kommun 007'));
    await timed('räkna träffar på tal', () => datasets.count(id, { search: '99999' }));
    await timed('räkna utan träff', () => datasets.count(id, { search: 'finns inte' }));
    // What Bearbeta asks: the hits counted in rounds, with the first page as soon as a round has found one.
    for (const [label, search] of [['text', 'Kommun 007'], ['tal', '99999'], ['utan träff', 'finns inte']]) {
      let last = performance.now(); let longest = 0; let first = 0; const t0 = last;
      const found = D.require('data/row-hits').start(id, { search }, (f) => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (!first && f.total) first = now - t0; });
      await timed(`i omgångar, ${label}`, () => found.finished);
      lines.push(`första träffarna efter ${Math.round(first)} ms, längsta omgången ${Math.round(longest)} ms`);
      assert.equal(found.total, await datasets.count(id, { search }));
      if (found.total) await timed('sidan med de sista träffarna', () => found.page(Math.max(0, found.total - 100), 100));
    }
    return told();
  }, 300000);

  test('perf: Bearbetas tabell, med långa uppgifter på sidan (mål högst 50 ms)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    const long = [];
    let observer = null;
    try {
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      const until = Date.now() + 240000; const late = () => { if (Date.now() > until) throw new Error('the table did not show what was asked for'); };
      const table = async () => { for (;;) { late(); const el = root.querySelector('.dm-center dm-table'); if (el && el.querySelector('.dm-tr .dm-td')) return /** @type {any} */ (el); await wait(20); } };
      await table();
      await wait(1000);
      if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) {
        observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); });
        observer.observe({ entryTypes: ['longtask'] });
      }
      const step = async (label, act, shown) => {
        long.length = 0;
        await timed(label, async () => { act(); for (;;) { late(); await wait(10); const el = root.querySelector('.dm-center dm-table'); if (el && shown(el)) return; } });
        await wait(300);
        lines.push(`långa uppgifter: ${observer ? (long.length ? long.join(', ') + ' ms' : 'inga') : 'mäts inte här'}`);
      };
      const cell = (el, column) => { const tr = el.querySelector('.dm-tr'); const td = tr && tr.querySelectorAll('.dm-td:not(.dm-rownum)')[columns.indexOf(column)]; return td ? td.textContent.replace(/\s/g, '') : ''; };
      const head = (column) => /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-center dm-table .dm-th-sort'))[columns.indexOf(column)]);
      await step('sortera på v1', () => head('v1').click(), (el) => cell(el, 'v1') === '0');
      await step('och åt andra hållet', () => head('v1').click(), (el) => cell(el, 'v1') === '99999');
      const el = await table();
      await step('bläddra till mitten', () => { el.scroller.scrollTop = el.scroller.scrollHeight / 2; }, (e) => { const td = e.querySelector('.dm-tr .dm-td:not(.dm-rownum)'); return !!td && Number(cell(e, 'v1')) < 60000 && Number(cell(e, 'v1')) > 40000; });
      await step('filtrera på text', () => { const field = root.querySelector('[data-table-search]'); /** @type {any} */ (field).value = '"Kommun 007"'; field.dispatchEvent(new Event('input', { bubbles: true })); }, (e) => cell(e, 'kommun') === 'Kommun007');
      assert.ok(true);
      return told();
    } finally { if (observer) observer.disconnect(); root.remove(); }
  }, 300000);

  test('perf: städa', async (assert) => { if (id) await datasets.remove(id); assert.ok(true); return 'ok'; }, 120000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Where the time of a large delimited file goes (P-3157), step by step, with other ways to carry the rows tried beside today's. It measures and holds no time. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import'); const csv = D.require('io/importers/csv'); const datasets = D.require('data/datasets'); const types = D.require('data/types'); const turns = D.require('platform/turns');
  const say = (/** @type {string} */ x) => console.log('DATASPATIUM-LOG: csv-stages ' + x);
  const now = () => performance.now(); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const ROWS = 300000;
  /** The table of tests/perf-app.js. */
  function table() {
    const parts = ['kommun;kod;ar;' + Array.from({ length: 17 }, (_x, i) => 'v' + (i + 1)).join(';') + '\n'];
    for (let i = 0; i < ROWS; i += 10000) { let s = ''; for (let k = i; k < i + 10000; k++) s += `Kommun ${k % 290};${100 + (k % 290)};${2000 + (k % 25)};` + Array.from({ length: 17 }, (_x, c) => (k * 7919 + c * 104729) % 100000).join(';') + '\n'; parts.push(s); }
    return new File(parts, 'tabell.csv', { type: 'text/csv' });
  }
  /** A step's time and the longest time the page could not answer in it. @param {() => any} work */
  async function took(work) {
    const channel = new MessageChannel(); let last = now(); let most = 0; let on = true;
    channel.port1.onmessage = () => { const t = now(); most = Math.max(most, t - last); last = t; if (on) channel.port2.postMessage(0); }; channel.port2.postMessage(0);
    const t0 = now(); const got = await work(); const ms = now() - t0; await wait(0); on = false; channel.port1.close(); return { got, ms: Math.round(ms), most: Math.round(most) };
  }
  const told = (/** @type {string} */ name, /** @type {any} */ x) => `${name} ${x.ms} (stop ${x.most})`;

  test('csv stages: the steps as they are, on the page and beside it', async () => {
    const file = table(); const had = csv.limits.page;
    try {
      await csv.preview(new File(['a;b\n1;2\n'], 'liten.csv'), {});
      for (const round of [1, 2, 3]) for (const where of ['beside', 'page']) {
        csv.limits.page = where === 'page' ? Infinity : had;
        const read = await took(() => csv.parse(file, {})); const t = read.got; const specs = await took(() => types.inferColumns(t.columns, t.rows).map((/** @type {any} */ c) => Object.assign({ include: true }, c)));
        const typed = await took(() => importer.materializeInTurns(t, specs.got)); const handle = await datasets.createEmpty({ name: 'Steg', columns: typed.got.columns, source: { kind: 'file' } });
        const put = await took(() => datasets.appendImportRows(handle, typed.got.rows)); const end = await took(() => datasets.finishImport(handle)); await datasets.remove(handle.meta.id, { quiet: true });
        say(`${where} ${round}: ${[told('read', read), told('infer', specs), told('types', typed), told('insert', put), told('finish', end)].join(', ')}, sum ${read.ms + specs.ms + typed.ms + put.ms + end.ms}`); await wait(500);
      }
    } finally { csv.limits.page = had; }
    return 'ok';
  }, 240000);

  /** The worker of the trials: it reads the text once and then sends the rows in each way asked for. */
  function trialWorker(Papa) {
    let rows = /** @type {any[][]} */ ([]);
    self.onmessage = (ev) => {
      const m = ev.data; const t = [performance.now()]; const mark = () => t.push(performance.now());
      if (m.bytes) { const text = new TextDecoder().decode(m.bytes); mark(); const got = Papa.parse(text, { delimiter: '', delimitersToGuess: [';', ',', '\t', '|'], skipEmptyLines: 'greedy' }); mark(); rows = got.data; self.postMessage({ read: t.slice(1).map((x, i) => Math.round(x - t[i])) }); return; }
      const step = m.step; const enc = new TextEncoder();
      for (let i = 0; i < rows.length; i += step) {
        const part = rows.slice(i, i + step);
        if (m.way === 'rows') self.postMessage({ rows: part });
        else if (m.way === 'flat') self.postMessage({ flat: [].concat(...part), width: part[0].length });
        else { const text = part.map((r) => r.join('\u001f')).join('\u001e'); if (m.way === 'text') self.postMessage({ text }); else { const b = enc.encode(text); self.postMessage({ buffer: b.buffer }, [b.buffer]); } }
      }
      mark(); self.postMessage({ done: Math.round(t[1] - t[0]) });
    };
  }
  test('csv stages: the ways to carry the rows from the worker', async () => {
    const factory = await D.assets.vendorFactory('vendor/papaparse/papaparse.min.js'); const worker = D.workers.create({ namespace: 'csv', source: `(${trialWorker.toString()})((${factory})());`, name: 'csv', net: 'none' }); const bytes = await table().arrayBuffer();
    try {
      say('worker decode, parse: ' + (await new Promise((resolve) => { worker.onmessage = (/** @type {any} */ ev) => resolve(ev.data.read); worker.postMessage({ bytes }, [bytes]); })).join(', '));
      for (const round of [1, 2]) for (const [way, step] of /** @type {Array<[string, number]>} */ ([['rows', 2000], ['rows', 10000], ['rows', 50000], ['flat', 2000], ['text', 2000], ['text', 10000], ['buffer', 2000], ['buffer', 10000]])) {
        const rows = /** @type {any[][]} */ ([]); const dec = new TextDecoder(); let busy = 0;
        const x = await took(() => new Promise((resolve) => {
          worker.onmessage = (/** @type {any} */ ev) => {
            const t0 = now(); const m = ev.data; if (m.rows) for (const r of m.rows) rows.push(r);
            else if (m.flat) for (let i = 0; i < m.flat.length; i += m.width) rows.push(m.flat.slice(i, i + m.width));
            else if (m.text !== undefined || m.buffer) for (const line of (m.buffer ? dec.decode(m.buffer) : m.text).split('\u001e')) rows.push(line.split('\u001f'));
            busy += now() - t0; if (m.done !== undefined) resolve(m.done);
          };
          worker.postMessage({ way, step });
        }));
        say(`carry ${way} ${step} (${round}): ${x.ms} ms, longest stop ${x.most}, the worker ${x.got}, the page's handler ${Math.round(busy)}, ${rows.length} rows`); await wait(300);
      }
    } finally { worker.terminate(); }
    return 'ok';
  }, 240000);

  test('csv stages: the rows typed while the engine takes in those before', async () => {
    const file = table(); const read = await csv.parse(file, {}); const specs = () => types.inferColumns(read.columns, read.rows).map((/** @type {any} */ c) => Object.assign({ include: true }, c));
    for (const round of [1, 2]) for (const [step, ahead] of [[2000, 1], [5000, 1], [5000, 2], [5000, 4], [5000, 100]]) {
      const x = await took(async () => {
        const s = specs(); const head = importer.materialize({ columns: read.columns, rows: [] }, s); const handle = await datasets.createEmpty({ name: 'Steg', columns: head.columns, source: { kind: 'file' } });
        const out = /** @type {Promise<any>[]} */ ([]);
        for (let i = 0; i < read.rows.length; i += step) { const typed = await importer.materializeInTurns({ columns: read.columns, rows: read.rows.slice(i, i + step) }, s); if (out.length >= ahead) await out.shift(); out.push(handle.engine.insertRows('data', handle.columns.map((/** @type {any} */ c) => c.name), typed.rows, step)); await turns.next(); }
        await Promise.all(out); return handle;
      });
      const end = await took(() => datasets.finishImport(x.got)); say(`overlap ${step} rows, ${ahead} ahead (${round}): types and insert ${x.ms} (stop ${x.most}), finish ${end.ms}`); await datasets.remove(x.got.meta.id, { quiet: true }); await wait(300);
    }
    return 'ok';
  }, 240000);
})();

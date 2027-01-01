// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a second Python and a second R cost beside the person's own (P-3206), before an AI's code gets a session of its own: a step of
 * tests/perf-app.js (?step=sessions&of=<part>). The person's is the app's own bridge; the other is another copy of the same class, as nothing in
 * the app makes one yet. The parts: python-empty, r-empty, python-table and r-table (memory with none, one and two, and after the other has
 * ended once and three times), house (the benchmarks' house of 26 MB open and changed in the person's Python, IfcOpenShell in both), and time
 * (from the command to the answer: a new worker, one that runs, and one started again). The time part also asks the person's R for a
 * package once the other runs, and tells whose worker got it. Figures are told and never judged.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/perf-sessions', [], () => ({ run }));
  /** @param {{step: (label: string, act: () => any, shown?: () => any) => Promise<any>, point: (label: string) => Promise<number>, log: (s: string) => void, wait: (ms: number) => Promise<any>, shell: any, rows: number, of: string, drawn: () => any}} kit */
  async function run(kit) {
    const { step, point, log, wait, shell, of } = kit; const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    await D.ensure(['engines', 'model', 'draw']); const python = D.require('data/python-bridge'); const r = D.require('data/r-bridge');
    /** The code's printed lines; an error of the code fails the step. @param {any} bridge @param {string} code @param {boolean} [ai] */
    const said = async (bridge, code, ai) => {
      const off = ai ? datasets.onRead(() => {}) : null; // as an AI's run is followed: only the datasets the code names are brought
      try { const out = await bridge.run(code, { ai: !!ai }); const bad = out.entries.find((/** @type {any} */ e) => e.kind === 'error'); if (bad) throw new Error(bad.text); return out.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => String(e.text).trim()).join(' '); } finally { if (off) off(); }
    };
    const end = async (/** @type {any} */ bridge) => { await bridge.engine.close(); bridge.forget ? bridge.forget() : (bridge.ready = null); bridge.engine = null; };
    const grown = async (/** @type {string} */ who, /** @type {any} */ bridge) => log(`${of}: ${who} Pythons eget minne ${await said(bridge, 'import pyodide_js\nprint(round(pyodide_js._module.HEAPU8.length / 1e6))')} MB`);
    const other = (/** @type {string} */ kind) => (kind === 'python' ? new python.PythonBridge() : new r.RBridge()); const own = (/** @type {string} */ kind) => (kind === 'python' ? python.bridge : r.bridge);
    const leave = async () => { shell.store.set({ selectedId: null }); await shell.activate('hantera'); await wait(5000); };
    const table = async () => {
      const parts = ['kommun;kod;ar;' + Array.from({ length: 17 }, (_x, i) => 'v' + (i + 1)).join(';') + '\n'];
      for (let i = 0; i < kit.rows; i += 10000) { let s = ''; for (let k = i; k < Math.min(kit.rows, i + 10000); k++) s += `Kommun ${k % 290};${100 + (k % 290)};${2000 + (k % 25)};` + Array.from({ length: 17 }, (_x, c) => (k * 7919 + c * 104729) % 100000).join(';') + '\n'; parts.push(s); }
      return step(`${of}: läs in tabellen`, () => importer.run(new File(parts, 'tabell.csv', { type: 'text/csv' }), {}, null, 'Stor tabell'));
    };
    const READ = { python: 't = dm_read("Stor tabell")\nprint(len(t), t.v1.mean())', r: 't <- dm_read("Stor tabell")\ncat(nrow(t), mean(t$v1))' }; const SUM = { python: 'print(1 + 1)', r: 'cat(1 + 1)' };

    if (of === 'time') {
      if (!await table()) return; await leave();
      for (const kind of /** @type {Array<'python'|'r'>} */ (['python', 'r'])) {
        await step(`${of}: ${kind}: personens startar`, () => said(own(kind), SUM[kind])); // what is fetched is there from now on
        for (let n = 1; n <= 3; n++) {
          const ai = other(kind);
          await step(`${of}: ${kind}: ny arbetare, 1 + 1`, () => said(ai, SUM[kind], true)); await step(`${of}: ${kind}: redan igång, 1 + 1`, () => said(ai, SUM[kind], true));
          await step(`${of}: ${kind}: omstart, 1 + 1`, async () => { await ai.restart(); return said(ai, SUM[kind], true); });
          await step(`${of}: ${kind}: redan igång, tabellen första gången`, () => said(ai, READ[kind], true)); await step(`${of}: ${kind}: redan igång, tabellen igen`, () => said(ai, READ[kind], true)); await end(ai);
          const next = other(kind); await step(`${of}: ${kind}: ny arbetare, tabellen`, () => said(next, READ[kind], true));
          if (kind === 'python') await step(`${of}: ${kind}: redan igång, IfcOpenShell första gången`, () => said(next, 'import ifcopenshell\nprint(ifcopenshell.version)', true));
          // The person's own goes on as before, also while the other works.
          if (n === 1) {
            await step(`${of}: ${kind}: båda samtidigt`, async () => { const two = await Promise.all([said(own(kind), READ[kind]), said(next, READ[kind], true)]); if (two[0] !== two[1]) throw new Error(two.join(' / ')); });
            if (kind === 'r') {
              const two = D.workers.list().filter((/** @type {any} */ w) => w.dmNamespace === 'webr'); log(`${of}: r: ${two.length} arbetare, paket skickas ${own(kind).engine.interruptible ? 'genom filsystemet' : 'till arbetaren'}, personens motor pekar på ${own(kind).engine.worker() === two[0] ? 'sin egen' : 'den andras'} arbetare`);
              const got = await said(own(kind), 'suppressPackageStartupMessages(library(ggplot2))\ncat("ggplot2 finns")').catch((/** @type {any} */ err) => 'FICK INTE ' + String(err.message).slice(0, 200)); log(`${of}: r: personens R ber om ggplot2 medan den andra är igång: ${got}`);
            }
          }
          await end(next);
        }
      }
      return;
    }

    if (of === 'house') {
      await D.assets.loadScript('harness.js'); await D.assets.loadScript('fixtures/small-ifc.js'); D.define('tests/perf-step', [], () => ({ step, log, lost: [] })); await D.assets.loadScript('perf-work.js');
      const file = new File([D.require('tests/perf-block').blockText(10)], 'kvarteret.ifc'); await point(`${of}: tom app`);
      const meta = await step(`${of}: läs in huset`, () => importer.run(file, { format: 'model' }, null, 'Kvarteret')); if (!meta) return;
      await step(`${of}: öppna i 3D`, async () => { shell.store.set({ selectedId: meta.id }); await shell.activate('bearbeta'); }, kit.drawn); await point(`${of}: huset öppet i 3D, ingen Python`);
      const wall = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ = 'IfcWall' order by id limit 1"))[0];
      const mine = python.bridge; await step(`${of}: personens första ändring`, () => D.require('data/ifc-ops').previewChangeset(meta.id, [{ tool: 'edit_element', id: Number(wall.id), height: 2.5 }], { changesetId: 'tva-1', near: true })); if (mine.opened) await mine.opened;
      await grown('personens', mine); await point(`${of}: en Python, huset ändrat`);
      const ai = other('python'); await step(`${of}: AI:ns startar och läser in IfcOpenShell`, () => said(ai, 'import ifcopenshell\nprint(ifcopenshell.version)', true)); await grown('AI:ns', ai); await point(`${of}: två Python, IfcOpenShell i båda`);
      await step(`${of}: AI:ns öppnar huset`, () => said(ai, 'm = dm_ifc("Kvarteret")\nprint(len(m.by_type("IfcWall")))', true)); await grown('AI:ns', ai); await point(`${of}: två Python, huset öppet i båda`);
      await end(ai); await wait(20000); await point(`${of}: AI:ns stängd`); await end(mine); await wait(20000); await point(`${of}: båda stängda`);
      return;
    }

    const kind = /** @type {'python'|'r'} */ (of.split('-')[0]); const big = of.endsWith('-table'); const code = big ? READ[kind] : SUM[kind]; const name = kind === 'python' ? 'Python' : 'R';
    if (big) { if (!await table()) return; await leave(); } await point(`${of}: ingen ${name}`);
    const start = async (/** @type {any} */ bridge, /** @type {string} */ who, /** @type {boolean} */ ai) => { await step(`${of}: ${who}`, () => said(bridge, code, ai)); if (kind === 'python') await grown(who, bridge); };
    await start(own(kind), 'personens', false); await point(`${of}: en ${name}`);
    for (let n = 1; n <= 3; n++) { const ai = other(kind); await start(ai, 'AI:ns', true); if (n === 1) await point(`${of}: två ${name}`); await end(ai); if (n === 2) continue; await wait(20000); await point(`${of}: AI:ns stängd, gång ${n}`); }
    await end(own(kind)); await wait(20000); await point(`${of}: båda stängda`);
  }
})();

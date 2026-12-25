// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small building with a schedule, a plan kept before it and a cost schedule, and Bearbeta opened on it: for the tests of what
 * Tidplan and Kostnader do under the view (P-949, P-955–P-958).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/strip-fixture', [], () => {
    const g = (n) => "'0Strip" + String(n).padStart(16, '0') + "'";
    const time = (id, a, b) => `#${id}=IFCTASKTIME($,$,$,.ELAPSEDTIME.,$,'2026-01-${a}T07:00:00','2026-01-${b}T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);`;
    const task = (id, name, code, at, point) => `#${id}=IFCTASK(${g(id)},$,'${name}',$,$,'${code}',$,$,$,${point ? '.T.' : '.F.'},$,#${at},.CONSTRUCTION.);`;
    /** Grund, then Stomme and Tak side by side, then Klart; the plan kept lacks Tak and has Stomme two days earlier. */
    const PLAN = [`#9001=IFCWORKSCHEDULE(${g(9001)},$,'Bygget',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
      task(9010, 'Grund', 'A', 9020), task(9011, 'Stomme', 'B', 9021), task(9012, 'Tak', 'C', 9022), task(9013, 'Klart', 'D', 9023, true),
      time(9020, '05', '09'), time(9021, '10', '16'), time(9022, '10', '13'), time(9023, '16', '16'), `#9030=IFCRELASSIGNSTOCONTROL(${g(9030)},$,$,$,(#9010,#9011,#9012,#9013),$,#9001);`,
      ...[[9010, 9011], [9010, 9012], [9011, 9013], [9012, 9013]].map(([a, b], i) => `#${9031 + i}=IFCRELSEQUENCE(${g(9031 + i)},$,$,$,#${a},#${b},$,.FINISH_START.,$);`)];
    const KEPT = [`#9002=IFCWORKSCHEDULE(${g(9002)},$,'Grundplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.BASELINE.);`,
      task(9110, 'Grund', 'A', 9120), task(9111, 'Stomme', 'B', 9121), task(9113, 'Klart', 'D', 9123, true), time(9120, '05', '09'), time(9121, '10', '14'), time(9123, '14', '14'),
      `#9130=IFCRELASSIGNSTOCONTROL(${g(9130)},$,$,$,(#9110,#9111,#9113),$,#9002);`];
    /** Yttervägg covers one wall with a price per m², Städ is two pieces and covers nothing. @param {number} wall */
    const COSTS = (wall) => [`#9501=IFCCOSTSCHEDULE(${g(9501)},$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$);`, `#9511=IFCCOSTITEM(${g(9511)},$,'Yttervagg',$,$,'1.1',$,(#9521),(#9531));`, `#9512=IFCCOSTITEM(${g(9512)},$,'Stad',$,$,'1.2',$,(#9522),(#9532));`,
      '#9521=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(1000.),#9523,$,$,$,$,$,$);', '#9523=IFCMEASUREWITHUNIT(IFCAREAMEASURE(1.),#9524);', '#9524=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#9522=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(500.),$,$,$,$,$,$,$);',
      "#9531=IFCQUANTITYAREA('NetSideArea',$,#9524,10.,$);", "#9532=IFCQUANTITYCOUNT('Antal',$,$,2.,$);", `#9540=IFCRELASSIGNSTOCONTROL(${g(9540)},$,$,$,(#9511,#9512),$,#9501);`, `#9541=IFCRELASSIGNSTOCONTROL(${g(9541)},$,$,$,(#${wall}),$,#9511);`];
    /** The steps alone as a file. @param {string[]} list */
    const file = (list) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-22T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'].concat(list, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));

    async function waitFor(fn, ms, label) {
      const t0 = performance.now();
      for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
    }
    /**
     * The building with everything above, open in Bearbeta with a strip. @param {'schedule4d'|'costs5d'|'logbook'} strip
     * @param {(it: {root: HTMLElement, q: (sel: string) => any, walls: number[], shell: any, id: string, steps: (n: number) => Promise<any>, bare: (sel: string) => number}) => Promise<void>} run
     * @param {{more?: (walls: number[]) => string[], ready?: string}} [o] more records of the file, and what the strip shows once it is read
     */
    async function open(strip, run, o = {}) {
      const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div');
      root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
      document.body.appendChild(root);
      try {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root); const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'list.ifc' });
        const walls = [...plain.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
        const text = plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => PLAN.concat(KEPT, COSTS(walls[0]), o.more ? o.more(walls) : []).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
        const ds = await D.require('io/import').run(new File([text], 'list.ifc'), { format: 'model' }, null, 'Listhus'); made.push(ds.id);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
        shell.store.set({ selectedId: ds.id }); shell.activate('rita');
        await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
        const q = (sel) => /** @type {any} */ (root.querySelector(sel));
        q(`[data-model-${strip}-toggle]`).click();
        await waitFor(() => q(o.ready ? o.ready : strip === 'schedule4d' ? '[data-gantt="4"]' : '[data-costs5d-rows="2"]'), 60000, 'the strip');
        const count = () => root.querySelectorAll('[data-ai-changes] li').length;
        await run({ root, q, walls, shell, id: ds.id, steps: (n) => waitFor(() => count() === n, 20000, n + ' steps in Ändringar').catch((err) => { throw new Error(err.message + ', there are ' + count()); }),
          bare: (sel) => Array.from(root.querySelectorAll(sel + ' dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length });
      } finally {
        root.remove(); D.require('viz/model-draw').clearCache();
        for (const id of made) await datasets.remove(id).catch(() => {});
      }
    }
    return { PLAN, KEPT, COSTS, file, open, waitFor };
  });
})();

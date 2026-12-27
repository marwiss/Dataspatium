// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The road cards with a large road model (P-2171), measured on demand: tests/perf.html?part=road, with ?km= for another length and ?points= for
 * another scan. The road is made here (tests/fixtures/long-road). Each step tells its time and the browser's long tasks. On GitHub: a commit
 * whose message has [perf-road]. No time is enforced, only that each card gives its result and that the result is the made road's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const KM = Math.max(1, Number(params.get('km')) || 10); const POINTS = Math.max(1000, Number(params.get('points')) || 400000);
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const log = (/** @type {string} */ s) => console.log('DATASPATIUM-LOG: perf: ' + s);
  const /** @type {number[]} */ long = [];
  if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
  /** @param {string} label @param {() => any} work */
  async function step(label, work) {
    await wait(300); long.length = 0; const t0 = performance.now(); let out; let err = /** @type {any} */ (null); try { out = await work(); } catch (e) { err = e; } const ms = Math.round(performance.now() - t0); await wait(200);
    log(`${label} ${ms} ms, långa uppgifter: ${long.length ? `${long.length} (${long.reduce((a, b) => a + b, 0)} ms, längst ${long.slice().sort((a, b) => b - a).slice(0, 3).join(', ')} ms)` : 'inga'}${err ? ', FEL ' + String(err.message || err).slice(0, 300) : ''}`);
    if (err) throw err; return out;
  }
  /** A LAS 1.2 file of point format 0 to the millimetre. @param {number} n @param {(i: number) => number[]} of */
  function lasOf(n, of) {
    const b = new Uint8Array(227 + n * 20); const v = new DataView(b.buffer); const low = [Infinity, Infinity, Infinity]; const high = [-Infinity, -Infinity, -Infinity];
    b.set([0x4c, 0x41, 0x53, 0x46]); b[24] = 1; b[25] = 2; v.setUint16(94, 227, true); v.setUint32(96, 227, true); v.setUint16(105, 20, true); v.setUint32(107, n, true);
    for (let i = 0; i < n; i++) { const p = of(i); for (let k = 0; k < 3; k++) { v.setInt32(227 + i * 20 + k * 4, Math.round(p[k] * 1000), true); low[k] = Math.min(low[k], p[k]); high[k] = Math.max(high[k], p[k]); } b[227 + i * 20 + 15] = 2; }
    for (let k = 0; k < 3; k++) { v.setFloat64(131 + k * 8, 0.001, true); v.setFloat64(179 + k * 16, high[k], true); v.setFloat64(187 + k * 16, low[k], true); }
    return new File([b], 'vagen.las');
  }

  test(`perf road: ${KM} km`, async (assert) => {
    const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const /** @type {string[]} */ made = []; const /** @type {string[]} */ failed = [];
    const attempt = async (/** @type {string} */ label, /** @type {() => any} */ work, /** @type {(r: any) => string} */ say = () => '') => { try { const r = await step(label, work); const s = say(r); if (s) log(`${label}: ${s}`); return r; } catch (err) { failed.push(`${label}: ${String((err && (/** @type {any} */ (err)).stack) || err).slice(0, 400)}`); return null; } };
    const counts = (/** @type {any} */ r) => r.checks.map((/** @type {any} */ c) => `${c.id} ${c.status} ${c.count}`).join(', ');
    try {
      const road = D.require('tests/fixtures/long-road').made(KM); log(`${KM} km: ${road.parts} delar, ${road.triangles} trianglar mark, ${(road.text.length / 1e6).toFixed(1)} MB`);
      const ds = await step('läs in', () => run(new File([road.text], 'lang-vag.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Lång väg')); made.push(ds.id);
      await D.ensure(['kontrollera', 'road', 'draw', 'bearbeta'], () => null); const get = (/** @type {string} */ name) => D.require(name);
      const report = await attempt('linjens rapport', () => get('data/line-report').run(ds.id), counts);
      if (report) assert.deepEqual([report.lines.length, Math.round(report.lines[0].length), report.checks.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0)], [1, road.length, 0], JSON.stringify(report.lines[0].finds.slice(0, 5)));
      const free = await attempt('fri höjd', () => get('analysis/line-clearance').run(ds.id, { kind: 'own', need: 4.7 }), counts);
      if (free) { const low = free.checks.find((/** @type {any} */ c) => c.id === 'F02'); assert.equal(low.count, road.bridges.low, 'the bridges that are too low: ' + counts(free)); }
      await attempt('sikt längs vägen', () => get('analysis/line-sight').run(ds.id, { kind: 'car', speed: 80 }), counts);
      if (get('analysis/line-checks').offered(await datasets.get(ds.id))) await attempt('linjens regler', () => get('analysis/line-checks').run(ds.id, { vr: 80, kind: 'two' }), counts);
      await attempt('vägens mängder, form', () => get('analysis/road-quantities').run(ds.id, { step: 100, geometry: true }));
      await attempt('leveranskontrollen', () => get('analysis/road-delivery').run(ds.id), counts);

      const reading = get('data/road-reading'); const src = await reading.sourceOf(ds.id); const [item] = await reading.linesOf(src); const ground = await attempt('marken', () => reading.groundOf(src));
      const layers = [{ outline: [[4.2, -0.7], [0, -0.6], [-4.2, -0.7], [-3.5, -0.09], [0, 0], [3.5, -0.09]] }];
      if (ground) await attempt('massorna var femte meter', () => get('data/road-masses').massesOf(item.line, ground, { layers, side: 2, step: 5 }), (r) => { const curve = get('data/mass-haul').curveOf(r, 1); return `schakt ${Math.round(r.cut)} m³, fyllning ${Math.round(r.fill)} m³, ${r.sections.length} sektioner, ${curve.balance.length} balanspunkter`; });

      const cross = get('data/cross-sections'); const sheets = await D.ensure(['draw'], () => D.require('viz/model-sheets'));
      for (const n of [1, 5]) await attempt(`tvärsektioner, ${n}`, async () => (await sheets.sheetsOf(await datasets.get(ds.id), { drawings: Array.from({ length: n }, (_x, i) => cross.at(item, 1010 % road.length + i * 20)) })).sheets, (r) => `${r[0].facts.cut} skurna delar i den första`);

      // A scan of the road, a centimetre too high for a kilometre's first fifth.
      let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const file = lasOf(POINTS, () => { const d = r() * road.length; const out = (r() - 0.5) * 6.8; const p = road.point(d); return [p.x - out * Math.sin(p.a), p.y + out * Math.cos(p.a), p.z - Math.abs(out) * 0.025 + (d % 1000 < 200 ? 0.05 : 0.003)]; });
      const cloud = await attempt(`läs in ${POINTS} punkter`, () => run(file, { format: 'las' }, null, 'Skanning'));
      if (cloud) { made.push(cloud.id); await attempt('avvikelse mot skanningen', () => get('analysis/line-deviation').run(ds.id, { cloudId: cloud.id }), counts); }

      // The cards as the person has them in Kontrollera, with their diagrams, the ground's and the road's drawing left out.
      const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.append(root);
      try {
        const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (const end = Date.now() + 300000; ;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await wait(30); } };
        history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ x) => x.id === ds.id), 'the dataset');
        await attempt('öppna Kontrollera', async () => { shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera'); await until(() => D.require('tests/open-check').row(root, 'sight') || root.querySelector('[data-card="sight"]'), 'the list'); });
        for (const name of ['line-report', 'clearance', 'sight', 'linedev']) {
          const card = await attempt(`kortet ${name}, öppna`, () => D.require('tests/open-check').open(root, name)); if (!card) continue;
          await attempt(`kortet ${name}, kör`, async () => { const b = await until(() => card.querySelector(`[data-${name}-run]`), 'the button'); (b.querySelector('button') || b).click(); await until(() => card.querySelector(`[data-${name}-counts], [data-${name}-error]`), 'the result'); const bad = card.querySelector(`[data-${name}-error]`); if (bad) throw new Error(bad.textContent); return card.querySelectorAll('*').length; }, (x) => `${x} element`);
        }
      } finally { root.remove(); }
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    assert.deepEqual(failed, []); return 'measured';
  }, 1500000, { serial: true });
})();
